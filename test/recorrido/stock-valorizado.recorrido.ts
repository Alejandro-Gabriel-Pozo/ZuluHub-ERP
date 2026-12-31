import { readFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { leerZipComoTextos } from "../../src/adaptadores/xlsx/leer-zip-de-prueba";
import { articuloDeBase } from "../integracion/stock-apoyo";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «Valorizado» de Stock (DEC-STK-009) con la app REAL construida, un navegador real y una base real, entrando desde el menú. Previene lo que ninguna prueba de unidad ve: la pestaña que no aparece o
 * lleva a un 404, un componente de cliente que rompe en el navegador, o un costo mal cargado que sale en cero. El servidor (permiso `costos.ver`, alcance, aislamiento, total = suma del detalle) lo prueba
 * `test/integracion/stock-valorizado.test.ts`; acá se ve el camino de la persona gerente: una entrada con costo, otra sin costo, y la pestaña con el total y el «Sin costo» aparte.
 */
const base = inject("baseDePruebas");
const CELULAR = { width: 390, height: 844 } as const;
const stockAbierto = (CATALOGO_DE_MODULOS.stock.estado as string) === "disponible";

describe.skipIf(base === null || !stockAbierto)("recorrido del valorizado de stock", () => {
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

  // La entrada necesita un depósito: se agrega uno desde la pantalla de Depósitos, como lo haría la persona.
  const agregarDeposito = async (nombre: string) => {
    await pagina.goto(`${mundo.url}/stock/depositos/nuevo`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByLabel("Nombre", { exact: true }).fill(nombre);
    await pagina.getByLabel("De venta").check();
    await pagina.getByRole("button", { name: "Agregar depósito" }).click();
    await pagina.waitForURL((url) => url.pathname === "/stock/depositos");
    await pagina.getByText(nombre, { exact: true }).waitFor();
  };

  const registrarEntrada = async (articulo: string, cantidad: string, costo?: string) => {
    await pagina.goto(`${mundo.url}/stock/existencias`);
    await pagina.waitForLoadState("networkidle");
    await pagina.getByRole("link", { name: "Entrada", exact: true }).click();
    await pagina.waitForURL("**/stock/movimientos/entrada");
    await pagina.getByLabel("Artículo").selectOption(articulo);
    await pagina.getByLabel("Cantidad").fill(cantidad);
    await pagina.getByLabel("Motivo").selectOption({ label: "Compra" });
    if (costo !== undefined) await pagina.getByLabel("Costo por unidad").fill(costo);
    await pagina.getByRole("button", { name: "Registrar" }).dblclick();
    await pagina.waitForURL((url) => url.pathname === "/stock/movimientos");
    await pagina.waitForLoadState("networkidle");
  };

  it("desde el menú «Stock» se llega a la pestaña «Valorizado»: muestra el total, el costo y el valor de lo que tiene costo y marca «Sin costo» lo que no, sin ponerlo en cero", async () => {
    await agregarDeposito("Cocina");
    const conCosto = await articuloDeBase(mundo.mundo.dueno, { empresa: mundo.empresa });
    const sinCosto = await articuloDeBase(mundo.mundo.dueno, { empresa: mundo.empresa });
    await registrarEntrada(conCosto.articulo, "10", "125");
    await registrarEntrada(sinCosto.articulo, "4");

    // Por el menú: en el celular «Stock» está dentro del desplegable de Catálogo y entra por Existencias.
    await pagina.goto(`${mundo.url}/stock/depositos`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Catálogo");
    await pagina.getByRole("link", { name: "Stock", exact: true }).click();
    await pagina.waitForURL("**/stock/existencias");
    const pestana = pagina.getByRole("main").getByRole("link", { name: "Valorizado" });
    await pestana.waitFor();
    expect(await pestana.getAttribute("href")).toBe("/stock/valorizado");
    await pestana.click();
    await pagina.waitForURL("**/stock/valorizado");
    await pagina.waitForLoadState("networkidle");

    // El total es el de lo que tiene costo: 10 × $ 125 = $ 1.250,00; lo que no tiene costo no suma.
    await pagina.getByText("$ 1.250,00").first().waitFor();
    expect(await pagina.getByText("$ 125,00", { exact: true }).count()).toBe(1);
    expect(await pagina.getByText("Total", { exact: true }).count()).toBe(1);
    // «Sin costo» aparece en el total (no lo incluye) y en el artículo sin costo, y no hay un cero inventado.
    expect(await pagina.getByText("Sin costo", { exact: true }).count()).toBe(2);
    expect(await pagina.getByText("$ 0,00", { exact: true }).count()).toBe(0);
    expect(await pagina.getByRole("heading", { name: "Valorizado" }).count()).toBe(1);
    expect(
      await pagina
        .getByRole("main")
        .getByRole("link", { name: "Valorizado" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  const bajar = async (clic: () => Promise<void>) => {
    const [descarga] = await Promise.all([pagina.waitForEvent("download"), clic()]);
    const zip = leerZipComoTextos(new Uint8Array(readFileSync(await descarga.path())));
    for (const [nombre, xml] of zip)
      if (nombre.startsWith("xl/worksheets/")) expect(xml).not.toContain("<f");
    return { nombre: descarga.suggestedFilename(), libro: zip.get("xl/workbook.xml") ?? "" };
  };

  it("«Exportar» baja las existencias a Excel y, en «Movimientos», el período elegido; repetir la descarga anda igual", async () => {
    await pagina.goto(`${mundo.url}/stock/valorizado`);
    await pagina.waitForLoadState("networkidle");
    const enlace = pagina.getByRole("link", { name: "Exportar" });
    for (let vez = 0; vez < 2; vez += 1) {
      const existencias = await bajar(() => enlace.click());
      expect(existencias.nombre).toMatch(/^Existencias_\d{4}-\d{2}-\d{2}\.xlsx$/);
      expect(existencias.libro).toContain('name="Existencias"');
    }

    await pagina.goto(`${mundo.url}/stock/movimientos`);
    await pagina.waitForLoadState("networkidle");
    const hoy = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const ayer = new Date(Date.now() - 27 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await pagina.locator("summary", { hasText: "Exportar" }).click();
    await pagina.getByLabel("Desde").fill(ayer);
    await pagina.getByLabel("Hasta").fill(hoy);
    const movimientos = await bajar(() => pagina.getByRole("button", { name: "Exportar" }).click());
    expect(movimientos.nombre).toBe(`Movimientos_${ayer}_${hoy}.xlsx`);
    expect(movimientos.libro).toContain('name="Movimientos"');
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un depósito ajeno o un cursor roto en la dirección dan el mensaje genérico en vez de romper", async () => {
    for (const consulta of [
      "deposito=00000000-0000-4000-8000-000000000000",
      "despues=no-es-un-cursor",
    ]) {
      const respuesta = await pagina.goto(`${mundo.url}/stock/valorizado?${consulta}`);
      await pagina.waitForLoadState("networkidle");
      expect(respuesta?.status()).toBe(200);
      await pagina.getByText("Esta acción no está permitida").waitFor();
    }
    vigilante.tomar();
  });
});
