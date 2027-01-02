import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { desbordeHorizontal } from "./apoyo/ancho";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «CONSULTAS» de alojamiento de punta a punta en la app REAL (DEC-RES-228): el gerente llega por el MENÚ, carga una (doble
 * toque = una; sin contacto no se pierde lo escrito), la atiende, la pasa a cliente avisando fichas parecidas, y con dos
 * pestañas una pantalla vieja no revive una descartada. En cada paso: sin violaciones graves de accesibilidad y sin
 * correrse de costado a 390 y 360 px ni con la letra en 28 px. El módulo está en desarrollo: se lee «disponible» SOLO en
 * el proceso de esta app. Con `PEDERNAL_CAPTURAS=<carpeta>` guarda las capturas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const CAPTURAS = process.env["PEDERNAL_CAPTURAS"] ?? "";
const NOMBRE = "María de los Ángeles Fernández Etchegaray";

/** Una fecha a `n` días de hoy en Argentina. */
const dia = (n: number): string =>
  new Date(Date.now() - 3 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(base === null)("recorrido de «Consultas» de alojamiento", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  const contar = async (sql: string) =>
    Number((await mundo.mundo.dueno.query<{ n: string }>(sql, [mundo.empresa])).rows[0]?.n ?? "0");
  const consultas = () => contar("select count(*)::text as n from consulta where empresa_id = $1");
  const fichas = () => contar("select count(*)::text as n from parte where empresa_id = $1");

  /** Mira la pantalla en celular (390 y 360), con letra de 28 px y en escritorio. */
  const mirar = async (nombre: string) => {
    for (const [ancho, letra] of [
      [390, ""],
      [360, ""],
      [390, "28px"],
      [390, "34px"],
      [360, "34px"],
      [1280, ""],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
      expect(await desbordeHorizontal(pagina), `${nombre} ${ancho} ${letra}`).toBeLessThanOrEqual(
        0,
      );
      if (CAPTURAS !== "") {
        mkdirSync(CAPTURAS, { recursive: true });
        await pagina.screenshot({
          path: join(
            CAPTURAS,
            `${nombre}-${ancho}${letra === "" ? "" : `-letra${parseInt(letra, 10)}`}.png`,
          ),
          fullPage: true,
        });
      }
    }
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  };
  const boton = (nombre: string) =>
    pagina.getByRole("main").getByRole("button", { name: nombre, exact: true });
  const dobleToque = async (nombre: string) => {
    const respuesta = pagina.waitForResponse((r) => r.request().method() === "POST");
    await boton(nombre).dblclick();
    await respuesta;
    await pagina.waitForLoadState("networkidle");
  };
  const porElMenu = async () => {
    await pagina.goto(`${mundo.url}/`);
    const menu = await abrirAreaDelMenu(pagina, "Ventas");
    await menu.getByRole("link", { name: "Consultas", exact: true }).click();
    await pagina.getByRole("heading", { level: 1, name: "Consultas" }).waitFor();
    await pagina.waitForLoadState("networkidle");
  };
  const cargar = async () => {
    await pagina.getByRole("main").getByRole("link", { name: "Cargar consulta" }).click();
    await pagina.getByRole("heading", { level: 1, name: "Cargar consulta" }).waitFor();
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Nombre").fill(NOMBRE);
    await pagina.getByLabel("Entrada").fill(dia(10));
    await pagina.getByLabel("Salida").fill(dia(12));
    await pagina
      .getByLabel("Mensaje")
      .fill("¿Aceptan mascotas? Llegaríamos tarde (después de las 23).");
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulos: ["facturacion", "reservas", "clientes", "consultas_de_alojamiento"],
      activarModulosEnDesarrollo: true,
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("carga desde el menú: sin contacto avisa y no pierde lo escrito; doble toque en «Guardar» deja una", async () => {
    await porElMenu();
    await mirar("1-consultas-vacia");
    await cargar();
    await dobleToque("Guardar");
    await pagina.getByText("Cargá un teléfono o un correo válido").waitFor();
    expect(await pagina.getByLabel("Nombre").inputValue()).toBe(NOMBRE);
    expect(await consultas()).toBe(0);
    await mirar("2-sin-contacto");
    await pagina.getByLabel("Teléfono").fill("299 555 0101");
    await dobleToque("Guardar");
    await pagina.getByRole("heading", { level: 2, name: NOMBRE }).waitFor();
    expect(await consultas()).toBe(1);
    await pagina.getByText("¿Aceptan mascotas?").waitFor();
    await mirar("3-ficha-nueva");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("la atiende y crea el cliente con doble toque: queda una sola ficha", async () => {
    await dobleToque("Atender");
    await pagina.getByText("En seguimiento", { exact: true }).waitFor();
    const antes = await fichas();
    await dobleToque("Crear cliente");
    await pagina.getByRole("link", { name: "Ver cliente" }).waitFor();
    expect(await fichas()).toBe(antes + 1);
    await mirar("4-con-cliente");
    await porElMenu();
    await mirar("4b-lista-en-seguimiento");
    await pagina.getByRole("link", { name: new RegExp(NOMBRE) }).click();
    await pagina.getByRole("heading", { level: 2, name: NOMBRE }).waitFor();
    expect(vigilante.tomar()).toEqual([]);
  });

  it("otra consulta de la misma persona avisa la ficha parecida y se vincula esa, sin crear otra", async () => {
    await porElMenu();
    await mirar("5-consultas-con-una");
    await cargar();
    await pagina.getByLabel("Teléfono").fill("299 555 0101");
    await dobleToque("Guardar");
    const parecidas = pagina.getByLabel("Hay fichas parecidas");
    await parecidas.waitFor();
    await mirar("6-fichas-parecidas");
    const antes = await fichas();
    const opcion = await parecidas.locator("option", { hasText: "mismo teléfono" }).textContent();
    await parecidas.selectOption({ label: opcion ?? "" });
    await dobleToque("Vincular cliente");
    await pagina.getByRole("link", { name: "Ver cliente" }).waitFor();
    expect(await fichas()).toBe(antes);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("con dos pestañas, la que quedó vieja no revive una descartada: avisa", async () => {
    const vieja = await contexto.newPage();
    await vieja.goto(pagina.url());
    await vieja.waitForLoadState("networkidle");
    await boton("Descartar").click();
    const hoja = pagina.getByRole("dialog");
    await hoja.getByLabel("Motivo (opcional)").fill("Sin lugar esa semana");
    await mirar("7-descartar");
    await hoja.getByRole("button", { name: "Descartar", exact: true }).dblclick();
    await pagina.getByText("Descartada", { exact: true }).waitFor();
    await pagina.waitForLoadState("networkidle");
    await vieja.getByRole("main").getByRole("button", { name: "Atender", exact: true }).click();
    await vieja.getByText("Otra persona cambió esta consulta. Volvé a abrirla").waitFor();
    await vieja.close();
    expect(
      await contar(
        "select count(*)::text as n from consulta where empresa_id = $1 and estado = 'DESCARTADA'",
      ),
    ).toBe(1);
    await mirar("8-descartada");
    await pagina.goto(`${mundo.url}/reservas/consultas?ver=descartadas`);
    await pagina.getByRole("link", { name: new RegExp(NOMBRE) }).waitFor();
    await mirar("9-lista-descartadas");
    expect(vigilante.tomar()).toEqual([]);
  });
});
