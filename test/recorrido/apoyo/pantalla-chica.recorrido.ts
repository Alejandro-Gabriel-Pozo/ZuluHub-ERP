import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  REGLAS_DE_PANTALLA_CHICA,
  auditarPantallaChica,
  lineaDeInforme,
  medirPantallaChica,
} from "./pantalla-chica";

/**
 * Las reglas de pantalla chica (`pantalla-chica.ts`) en Chromium real: un caso MALO por regla (la violación inyectada: si la regla se debilita, su caso deja de dar su hallazgo y esta prueba se pone
 * roja) y varios BUENOS (el selector con valor corto o recortado con puntos suspensivos, una casilla medida por su rótulo, un enlace dentro de un texto). No necesita la app ni la base: arma la pantalla
 * con `setContent`. Previene: que la medición de pantalla chica se debilite en silencio mientras corre «solo midiendo» (DEC-PAN-001 a DEC-PAN-003).
 */
const CELULAR = { width: 390, height: 844 } as const;
/** Lo mínimo de los tokens (`apps/web/ui/tokens.css`): la medición lee `--objetivo-minimo` de la página. */
const TOKENS = ":root{--objetivo-minimo:3rem}body{margin:0;font:16px sans-serif}";
const pantalla = (cuerpo: string) =>
  `<!doctype html><meta charset="utf-8"><style>${TOKENS}</style>${cuerpo}`;

const CASOS_MALOS: Readonly<Record<(typeof REGLAS_DE_PANTALLA_CHICA)[number], string>> = {
  "R-SCROLL": pantalla('<div style="width:600px;height:48px">ancho de más</div>'),
  "R-TACTIL": pantalla('<button style="width:30px;height:30px;padding:0">x</button>'),
  "R-SUPERPOSICION": pantalla(
    '<div><div style="height:48px">fila uno</div><div style="height:48px;margin-top:-20px">fila dos</div></div>',
  ),
  "R-SELECTOR": pantalla(
    '<select style="width:48px;height:48px;padding:0"><option>Transferencia bancaria</option></select>',
  ),
  "R-BOTON-RECORTADO": pantalla(
    '<button style="width:80px;height:48px;overflow:hidden;white-space:nowrap;padding:0 8px">Confirmar el cobro completo</button>',
  ),
};

const CASO_BUENO = pantalla(`
  <div style="display:flex;flex-direction:column;gap:8px;padding:8px">
    <button style="min-width:48px;min-height:48px">Cobrar</button>
    <a href="/uno" style="display:block;min-height:48px">Ir a la cuenta</a>
    <p>Un texto largo con un <a href="/dos">enlace dentro del texto</a> que no se mide como botón, porque va en línea.</p>
    <label style="display:flex;align-items:center;min-height:48px"><input type="checkbox" style="width:16px;height:16px"> Recordar</label>
    <select style="width:240px;height:48px"><option>Efectivo</option></select>
    <select style="width:120px;height:48px"><option>Transferencia bancaria</option></select>
    <div style="display:flex;gap:8px"><div style="width:100px;height:48px">uno</div><div style="width:100px;height:48px">dos</div></div>
    <div style="position:relative;height:48px"><div style="height:48px">base</div><span style="position:absolute;top:0;left:0;width:20px;height:20px">1</span></div>
  </div>`);

describe("pantalla chica: una violación inyectada por regla", () => {
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;

  beforeAll(async () => {
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ viewport: CELULAR });
    pagina = await contexto.newPage();
  });

  afterAll(async () => {
    await contexto?.close();
    await navegador?.close();
  });

  it("hay un caso malo por cada regla, y solo por las reglas que existen", () => {
    expect(Object.keys(CASOS_MALOS).sort()).toEqual([...REGLAS_DE_PANTALLA_CHICA].sort());
  });

  for (const regla of REGLAS_DE_PANTALLA_CHICA) {
    it(`VIOLACIÓN: ${regla} se detecta en su caso malo y solo esa regla`, async () => {
      await pagina.setContent(CASOS_MALOS[regla]);
      const hallazgos = await auditarPantallaChica(pagina);
      expect([...new Set(hallazgos.map((h) => h.regla))]).toEqual([regla]);
    });
  }

  it("el caso bueno no da ningún hallazgo (selector corto, selector recortado con 6 o más caracteres, casilla por su rótulo, enlace en línea, insignia absoluta)", async () => {
    await pagina.setContent(CASO_BUENO);
    expect(await auditarPantallaChica(pagina)).toEqual([]);
  });

  it("la medición es estable: el mismo caso malo da lo mismo cinco veces seguidas", async () => {
    await pagina.setContent(CASOS_MALOS["R-SELECTOR"]);
    const primera = JSON.stringify(await auditarPantallaChica(pagina));
    for (let i = 0; i < 4; i++)
      expect(JSON.stringify(await auditarPantallaChica(pagina))).toBe(primera);
  });

  it("el piso de una pantalla de administración es el suyo (44 px), no el de operación", async () => {
    await pagina.setContent(
      pantalla(
        '<div style="--objetivo-minimo:2.75rem"><button style="width:46px;height:46px;padding:0">x</button></div>',
      ),
    );
    expect(await auditarPantallaChica(pagina)).toEqual([]);
    await pagina.setContent(
      pantalla('<button style="width:46px;height:46px;padding:0">x</button>'),
    );
    expect((await auditarPantallaChica(pagina)).map((h) => h.regla)).toEqual(["R-TACTIL"]);
  });

  it("solo mide: informa en el celular, calla en el escritorio y nunca lanza (ni con la página cerrada)", async () => {
    const lineas: string[] = [];
    await pagina.setContent(CASOS_MALOS["R-TACTIL"]);
    await medirPantallaChica(pagina, (l) => lineas.push(l));
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toContain("R-TACTIL");

    await pagina.setViewportSize({ width: 1366, height: 768 });
    await medirPantallaChica(pagina, (l) => lineas.push(l));
    expect(lineas).toHaveLength(1);
    await pagina.setViewportSize(CELULAR);

    const otraPagina = await contexto.newPage();
    await otraPagina.close();
    const sinMedir: string[] = [];
    await expect(medirPantallaChica(otraPagina, (l) => sinMedir.push(l))).resolves.toBeUndefined();
    expect(sinMedir).toHaveLength(1);
    expect(sinMedir[0]).toMatch(/^sin medir\t/);
  });

  it("la línea del informe lleva pantalla, regla, elemento y detalle separados por tabulador", () => {
    expect(
      lineaDeInforme("/s/app/caja", {
        regla: "R-TACTIL",
        donde: "button «x»",
        detalle: "mide 30×30",
      }),
    ).toBe("/s/app/caja\tR-TACTIL\tbutton «x»\tmide 30×30");
  });
});
