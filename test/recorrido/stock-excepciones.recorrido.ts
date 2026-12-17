import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «Excepciones» de Stock (DEC-STK-025) con la app REAL construida, un navegador real y una base real, entrando desde el menú. Previene lo que ninguna prueba de unidad ve: la pestaña que no aparece o lleva a
 * un 404, el formulario del día que rompe en el navegador, o la consulta que no llega a la base. Qué excepciones salen, el corte del día, el permiso `stock.ver`, el aislamiento y que no escribe nada los prueba
 * `test/integracion/stock-excepciones-de-negativo.test.ts`; acá se ve el camino de la persona gerente: un día sin excepciones lo dice, el día se cambia con el formulario y un día mal escrito en la dirección
 * da el mensaje genérico en vez de romper.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;
const stockAbierto = (CATALOGO_DE_MODULOS.stock.estado as string) === "disponible";

describe.skipIf(base === null || !stockAbierto)("recorrido de las excepciones de stock", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, { modulos: ["facturacion", "catalogo", "stock"] });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, viewport: CELULAR });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("desde el menú «Stock» se llega a «Excepciones»: sin nada en negativo lo dice, y el día se cambia con el formulario", async () => {
    // Por el menú: en el celular «Stock» está dentro del desplegable de Catálogo y entra por Existencias.
    await pagina.goto(`${mundo.url}/stock/depositos`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Catálogo");
    await pagina.getByRole("link", { name: "Stock", exact: true }).click();
    await pagina.waitForURL("**/stock/existencias");
    const pestana = pagina.getByRole("main").getByRole("link", { name: "Excepciones" });
    await pestana.waitFor();
    expect(await pestana.getAttribute("href")).toBe("/stock/excepciones");
    await pestana.click();
    await pagina.waitForURL("**/stock/excepciones");
    await pagina.waitForLoadState("networkidle");

    expect(await pagina.getByRole("heading", { name: "Excepciones" }).count()).toBe(1);
    await pagina.getByText("Sin excepciones en el día").waitFor();
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

    // El día: se aplica con «Aplicar filtros» y queda en la dirección y en el campo.
    await pagina.getByLabel("Fecha").fill("2026-01-15");
    await pagina.getByRole("button", { name: "Aplicar filtros" }).click();
    await pagina.waitForURL((url) => url.searchParams.get("fecha") === "2026-01-15");
    await pagina.waitForLoadState("networkidle");
    expect(await pagina.getByLabel("Fecha").inputValue()).toBe("2026-01-15");
    await pagina.getByText("Sin excepciones en el día").waitFor();
    expect(
      await pagina
        .getByRole("main")
        .getByRole("link", { name: "Excepciones" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un día que no existe en la dirección da el mensaje genérico en vez de romper", async () => {
    for (const consulta of ["fecha=2026-02-30", "fecha=ayer"]) {
      const respuesta = await pagina.goto(`${mundo.url}/stock/excepciones?${consulta}`);
      await pagina.waitForLoadState("networkidle");
      expect(respuesta?.status()).toBe(200);
      await pagina.getByText("Esta acción no está permitida").waitFor();
    }
    vigilante.tomar();
  });
});
