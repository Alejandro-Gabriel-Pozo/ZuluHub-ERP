import { readFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { leerZipComoTextos } from "../../src/adaptadores/xlsx/leer-zip-de-prueba";
import { proveedorDeBase } from "../integracion/compras-apoyo";
import { gastoDeBase, rubroDeBase } from "../integracion/compras-gastos-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { verificarLaPaginaDeRechazo } from "./apoyo/pagina-de-rechazo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «GASTO POR RUBRO Y SUCURSAL» (Compras GS-4) de punta a punta en la app REAL con un navegador real y un Postgres real, con la persona como GERENTE: llega desde el menú de Compras, elige el período y ve el gasto de octubre por
 * rubro y sucursal con sus dos columnas, su total y LA NOTA DEL IVA; baja el Excel (dos hojas, la nota, el importe exacto y sin fórmulas); el operador no ve la entrada y, si pide la dirección a mano, no recibe ningún archivo.
 * Lo que no ven las pruebas de componentes ni las de servidor: la ruta real con sus cabeceras, el enlace que baja de verdad y las lecturas reales.
 */
const base = inject("baseDePruebas");
const NOTA = "Las salidas de caja no discriminan IVA";

describe.skipIf(base === null)("recorrido de compras: Gasto por rubro y sucursal", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let persona = "";
  let sucursal = "";

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
  const entrada = () =>
    pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Gasto por rubro y sucursal", exact: true });

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "stock", "caja"],
      activarModulosEnDesarrollo: true,
    });
    const c = mundo.mundo.dueno;
    sucursal = (
      await c.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        mundo.empresa,
      ])
    ).rows[0]?.id as string;
    persona = (
      await c.query<{ persona_id: string }>(
        "select persona_id from membresia where empresa_id = $1 limit 1",
        [mundo.empresa],
      )
    ).rows[0]?.persona_id as string;
    const proveedor = await proveedorDeBase(
      c,
      { empresa: mundo.empresa, persona },
      "Luz del Norte",
    );
    const m = { empresa: mundo.empresa, persona, sucursal };
    const rubro = await rubroDeBase(c, m, "Limpieza");
    // Un gasto de octubre: neto $ 1.000 + IVA 21 % computable (cuenta el neto), 100 % a la sucursal.
    await gastoDeBase(c, m, proveedor, { rubro });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true, acceptDownloads: true });
    await contexto.addCookies([...mundo.cookies]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("el gerente llega desde el menú, elige octubre y ve el gasto por rubro y sucursal con la nota del IVA; baja el Excel con dos hojas, la nota y el importe exacto, sin fórmulas", async () => {
    await ir("/compras");
    await abrirAreaDelMenu(pagina, "Compras");
    await entrada().waitFor();
    expect(await entrada().getAttribute("href")).toBe("/compras/gasto-por-rubro");
    await entrada().click();
    await pagina.waitForURL("**/compras/gasto-por-rubro");
    await pagina.getByLabel("Desde").waitFor();
    expect(await pagina.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
      "Gasto por rubro y sucursal",
    ]);
    // Sin período aplicado no hay tabla, nota ni enlace (no se supone uno).
    expect(await pagina.locator("table").count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Exportar" }).count()).toBe(0);
    await pagina.getByLabel("Desde").fill("2026-10-01");
    await pagina.getByLabel("Hasta").fill("2026-10-31");
    await pagina.getByRole("button", { name: "Aplicar filtros" }).click();
    await pagina.waitForURL(/hasta=2026-10-31/);
    await pagina.getByRole("columnheader", { name: "Compras" }).waitFor();
    await pagina.getByRole("columnheader", { name: "Caja" }).waitFor();
    await pagina.getByRole("cell", { name: "Limpieza" }).waitFor();
    await pagina.getByText(NOTA).waitFor();
    expect(await pagina.locator("tfoot").innerText()).toContain("$ 1.000,00");
    await pagina.getByRole("heading", { name: "Salidas con factura" }).waitFor();
    await sinViolacionesDeAxe();
    // En el celular la tabla se desliza sola: la página no se corre hacia el costado.
    await pagina.setViewportSize({ width: 390, height: 844 });
    expect(
      await pagina.evaluate<number>("document.documentElement.scrollWidth"),
    ).toBeLessThanOrEqual(390);
    await sinViolacionesDeAxe();
    await pagina.setViewportSize({ width: 1280, height: 720 });
    const enlace = pagina.getByRole("link", { name: "Exportar" });
    expect(await enlace.getAttribute("href")).toBe(
      "/compras/gasto-por-rubro/exportar?desde=2026-10-01&hasta=2026-10-31",
    );
    const [descarga] = await Promise.all([pagina.waitForEvent("download"), enlace.click()]);
    expect(descarga.suggestedFilename()).toMatch(
      /^Gasto_por_rubro_y_sucursal_2026-10-01_2026-10-31_\d{4}-\d{2}-\d{2}\.xlsx$/,
    );
    const zip = leerZipComoTextos(new Uint8Array(readFileSync(await descarga.path())));
    const libro = zip.get("xl/workbook.xml") ?? "";
    expect(libro).toContain('name="Gasto por rubro y sucursal"');
    expect(libro).toContain('name="Salidas con factura"');
    expect(zip.get("xl/sharedStrings.xml") ?? "").toContain(NOTA);
    expect(zip.get("xl/worksheets/sheet1.xml") ?? "").toContain("<v>1000</v>");
    for (const [nombre, xml] of zip)
      if (nombre.startsWith("xl/worksheets/")) expect(xml).not.toContain("<f");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un período vacío sigue mostrando la nota del IVA", async () => {
    await ir("/compras/gasto-por-rubro?desde=2025-01-01&hasta=2025-01-31");
    await pagina.getByRole("columnheader", { name: "Compras" }).waitFor();
    await pagina.getByText(NOTA).waitFor();
    await sinViolacionesDeAxe();
  });

  it("un período de más de 12 meses no baja ningún archivo: responde la página de rechazo con el motivo", async () => {
    const respuesta = await ir(
      "/compras/gasto-por-rubro/exportar?desde=2025-01-01&hasta=2026-12-31",
    );
    expect(respuesta?.status()).toBeGreaterThanOrEqual(400);
    expect(respuesta?.headers()["content-disposition"]).toBeUndefined();
    expect(respuesta?.headers()["cache-control"]).toBe("private, no-store");
    expect(respuesta?.headers()["content-type"]).toContain("text/html");
    // La página de rechazo dice de dónde salió y el motivo, sin JSON ni códigos, y ofrece volver (DEC-PAN-122 y 150).
    await pagina
      .getByRole("heading", { level: 1, name: "Gasto por rubro y sucursal", exact: true })
      .waitFor();
    const cuerpo = await pagina.getByRole("main").innerText();
    expect(cuerpo).not.toContain("{");
    expect(cuerpo).not.toMatch(/[A-Z]{2,}(?:_[A-Z]+)+/);
    await verificarLaPaginaDeRechazo(pagina);
    await pagina.getByRole("link", { name: "Volver", exact: true }).click();
    await pagina.waitForURL((url) => url.pathname === "/compras/gasto-por-rubro");
    await pagina.getByRole("main").getByText("El período puede tener hasta 12 meses.").waitFor();
    expect(await pagina.getByLabel("Desde").inputValue()).toBe("2025-01-01");
    expect(await pagina.getByLabel("Hasta").inputValue()).toBe("2026-12-31");
    expect(await pagina.getByRole("link", { name: "Exportar" }).count()).toBe(0);
    await sinViolacionesDeAxe();
  });

  it("el operador no ve la entrada y, si pide la dirección a mano, no recibe ningún archivo", async () => {
    const c = mundo.mundo.dueno;
    await c.query("begin");
    try {
      await c.query("set local session_replication_role = replica");
      await c.query(
        "update membresia set rol = 'OPERADOR' where empresa_id = $1 and persona_id = $2",
        [mundo.empresa, persona],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
    await crearAsignacionDeBase(c, mundo.empresa, persona, sucursal);
    await ir("/compras");
    await abrirAreaDelMenu(pagina, "Compras");
    expect(await entrada().count()).toBe(0);
    const respuesta = await ir(
      "/compras/gasto-por-rubro/exportar?desde=2026-10-01&hasta=2026-10-31",
    );
    expect(respuesta?.status()).toBeGreaterThanOrEqual(400);
    expect(respuesta?.headers()["content-disposition"]).toBeUndefined();
  });
});
