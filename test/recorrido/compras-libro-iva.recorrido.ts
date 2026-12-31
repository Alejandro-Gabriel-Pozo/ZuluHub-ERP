import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { leerZipComoTextos } from "../../src/adaptadores/xlsx/leer-zip-de-prueba";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "../integracion/compras-apoyo";
import { crearAsignacionDeBase } from "../integracion/fixtures-identidad";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { verificarLaPaginaDeRechazo } from "./apoyo/pagina-de-rechazo";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";
import { abrirAreaDelMenu } from "./apoyo/menu";

/**
 * «LIBRO IVA COMPRAS» (PR-LIVA-1) de punta a punta en la app REAL con un navegador real y un Postgres real, con la persona como GERENTE: llega desde el menú de Compras, elige el período y ve una fila por comprobante con
 * sus totales; baja el Excel (sin fórmulas, con el importe exacto y el mismo contenido); anular un comprobante de octubre en noviembre deja octubre IGUAL y suma una fila «Anulación» en noviembre; el operador no ve la
 * entrada y, si pide la dirección a mano, no recibe ningún archivo. Lo que no ven las pruebas de componentes ni las de servidor: la ruta real con sus cabeceras, el enlace que baja de verdad y las lecturas reales.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de compras: Libro IVA Compras", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let persona = "";
  let sucursal = "";
  let facturaA = "";
  let proveedor = "";

  const ir = async (ruta: string) => {
    const respuesta = await pagina.goto(`${mundo.url}${ruta}`);
    await pagina.waitForLoadState("networkidle");
    return respuesta;
  };
  const verificarElPeriodoRechazado = async (desde: string, hasta: string, motivo: string) => {
    await pagina.getByRole("main").getByText(motivo).waitFor();
    expect(await pagina.getByLabel("Desde").inputValue()).toBe(desde);
    expect(await pagina.getByLabel("Hasta").inputValue()).toBe(hasta);
    expect(await pagina.getByRole("main").getByRole("table").count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Exportar" }).count()).toBe(0);
    for (const [ancho, letra] of [
      [390, "16px"],
      [360, "16px"],
      [360, "28px"],
    ] as const) {
      await pagina.setViewportSize({ width: ancho, height: 800 });
      await pagina.evaluate(`document.documentElement.style.fontSize = "${letra}"`);
      expect(
        await pagina.evaluate<boolean>("document.documentElement.scrollWidth <= window.innerWidth"),
      ).toBe(true);
      await sinViolacionesDeAxe();
    }
    await pagina.evaluate(`document.documentElement.style.fontSize = ""`);
    await pagina.setViewportSize({ width: 390, height: 844 });
  };
  const sinViolacionesDeAxe = async () => expect(await violacionesGravesDeAxe(pagina)).toEqual([]);

  /** Una factura de proveedor del mes de `fecha`, por SQL del dueño (como la deja el alta). */
  const factura = async (
    proveedor: string,
    tipo: "FACTURA_A" | "FACTURA_C",
    fecha: string,
    /** Importe en «Otro tributo» (0 = sin tributo). */
    otroTributo = 0,
  ) => {
    const c = mundo.mundo.dueno;
    const id = randomUUID();
    const a = tipo === "FACTURA_A";
    await c.query("begin");
    try {
      await c.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
           iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', $4, 4, $5, $6, $7, 0, 0, $8, $13, $8, $9, $9, 'Carnes del Sur', 'CON_COMPROBANTE', $10, $11, $12)`,
        [
          id,
          mundo.empresa,
          proveedor,
          tipo,
          numeroUnico(),
          fecha,
          a ? 1000 : 500,
          a ? 210 : 0,
          (a ? 1210 : 500) + otroTributo,
          claveDeCompra(),
          huellaAlAzar(),
          persona,
          otroTributo,
        ],
      );
      if (a) {
        await c.query(
          "insert into importe_por_alicuota (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, $2, '21', 1000, 210)",
          [mundo.empresa, id],
        );
      }
      if (otroTributo > 0) {
        await c.query(
          "insert into tributo_de_comprobante (empresa_id, comprobante_id, numero, tipo, descripcion, importe) values ($1, $2, 1, 'OTRO_TRIBUTO', 'Tasa municipal', $3)",
          [mundo.empresa, id, otroTributo],
        );
      }
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
    return id;
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras", "stock"],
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
    proveedor = await proveedorDeBase(c, { empresa: mundo.empresa, persona }, "Carnes del Sur");
    facturaA = await factura(proveedor, "FACTURA_A", "2026-10-10");
    await factura(proveedor, "FACTURA_C", "2026-10-12");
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

  it("el gerente llega desde el menú, elige octubre y ve una fila por comprobante con sus totales; baja el Excel con el importe exacto y sin fórmulas", async () => {
    await ir("/compras");
    await abrirAreaDelMenu(pagina, "Compras");
    const entrada = pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Libro IVA Compras", exact: true });
    await entrada.waitFor();
    expect(await entrada.getAttribute("href")).toBe("/compras/libro-iva");
    await entrada.click();
    await pagina.waitForURL("**/compras/libro-iva");
    await pagina.getByLabel("Desde").waitFor();
    expect(await pagina.getByRole("heading", { level: 1 }).allTextContents()).toEqual([
      "Libro IVA Compras",
    ]);
    // Sin período aplicado no hay tabla ni enlace (no se supone uno).
    expect(await pagina.locator("table").count()).toBe(0);
    expect(await pagina.getByRole("link", { name: "Exportar" }).count()).toBe(0);
    await pagina.getByLabel("Desde").fill("2026-10-01");
    await pagina.getByLabel("Hasta").fill("2026-10-31");
    await pagina.getByRole("button", { name: "Aplicar filtros" }).click();
    await pagina.waitForURL(/hasta=2026-10-31/);
    await pagina.getByRole("columnheader", { name: "Crédito fiscal computable" }).waitFor();
    // Encabezado, las dos facturas y los totales.
    expect(await pagina.getByRole("row").count()).toBe(4);
    expect(await pagina.locator("tfoot").innerText()).toContain("$ 1.710,00");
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
      "/compras/libro-iva/exportar?desde=2026-10-01&hasta=2026-10-31",
    );
    const [descarga] = await Promise.all([pagina.waitForEvent("download"), enlace.click()]);
    expect(descarga.suggestedFilename()).toMatch(
      /^Libro_IVA_Compras_2026-10-01_2026-10-31_\d{4}-\d{2}-\d{2}\.xlsx$/,
    );
    const zip = leerZipComoTextos(new Uint8Array(readFileSync(await descarga.path())));
    expect(zip.get("xl/workbook.xml") ?? "").toContain('name="Libro IVA Compras"');
    const hoja = zip.get("xl/worksheets/sheet1.xml") ?? "";
    expect(hoja).toContain("<v>1210</v>");
    for (const [nombre, xml] of zip)
      if (nombre.startsWith("xl/worksheets/")) expect(xml).not.toContain("<f");
    expect(vigilante.tomar()).toEqual([]);
  });

  it("anular una factura de octubre en noviembre deja octubre igual y suma una fila «Anulación» en noviembre", async () => {
    const c = mundo.mundo.dueno;
    await c.query(
      `update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $1, anulado_en = '2026-11-10T15:00:00Z', motivo_de_anulacion = 'Error de carga' where id = $2 and empresa_id = $3`,
      [persona, facturaA, mundo.empresa],
    );
    await ir("/compras/libro-iva?desde=2026-10-01&hasta=2026-10-31");
    await pagina.getByRole("columnheader", { name: "Proveedor" }).waitFor();
    // Octubre sigue con las dos facturas y los mismos totales: la anulada no desaparece ni cambia.
    expect(await pagina.getByRole("row").count()).toBe(4);
    expect(await pagina.locator("tfoot").innerText()).toContain("$ 1.710,00");
    expect(await pagina.getByRole("cell", { name: "Anulación", exact: true }).count()).toBe(0);
    await ir("/compras/libro-iva?desde=2026-11-01&hasta=2026-11-30");
    await pagina.getByRole("columnheader", { name: "Proveedor" }).waitFor();
    expect(await pagina.getByRole("row").count()).toBe(3);
    await pagina.getByRole("cell", { name: "Anulación", exact: true }).waitFor();
    await pagina.getByRole("cell", { name: "-$ 1.210,00" }).first().waitFor();
    await pagina.getByRole("cell", { name: "Error de carga" }).waitFor();
    await sinViolacionesDeAxe();
  });

  it("lo cargado en «Otro tributo» se avisa con su cantidad (DEC-COM-233); lo anulado deja de contar y sin nada no hay aviso", async () => {
    // Agosto: un mes aparte, para no mover las filas de las otras pruebas.
    const agosto = "/compras/libro-iva?desde=2026-08-01&hasta=2026-08-31";
    const uno = await factura(proveedor, "FACTURA_C", "2026-08-10", 10);
    const aviso = pagina.getByRole("main").getByRole("status");
    await ir(agosto);
    await aviso
      .getByText("Hay 1 importe en «Otro tributo». Revisalo antes de cerrar el mes.")
      .waitFor();
    await sinViolacionesDeAxe();
    const dos = await factura(proveedor, "FACTURA_C", "2026-08-11", 5);
    await ir(agosto);
    await aviso
      .getByText("Hay 2 importes en «Otro tributo». Revisalos antes de cerrar el mes.")
      .waitFor();
    await mundo.mundo.dueno.query(
      `update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $1, anulado_en = now(), motivo_de_anulacion = 'Error de carga' where id = any($2) and empresa_id = $3`,
      [persona, [uno, dos], mundo.empresa],
    );
    await ir(agosto);
    await pagina.getByRole("columnheader", { name: "Proveedor" }).waitFor();
    expect(await pagina.getByText("antes de cerrar el mes").count()).toBe(0);
    expect(vigilante.tomar()).toEqual([]);
  });

  it("un período de más de 12 meses no baja ningún archivo: responde la página de rechazo con el motivo", async () => {
    const respuesta = await ir("/compras/libro-iva/exportar?desde=2025-01-01&hasta=2026-12-31");
    expect(respuesta?.status()).toBeGreaterThanOrEqual(400);
    expect(respuesta?.headers()["content-disposition"]).toBeUndefined();
    expect(respuesta?.headers()["cache-control"]).toBe("private, no-store");
    expect(respuesta?.headers()["content-type"]).toContain("text/html");
    // La página de rechazo dice de dónde salió y el motivo, sin JSON ni códigos, y ofrece volver (DEC-PAN-122).
    await pagina
      .getByRole("heading", { level: 1, name: "Libro IVA Compras", exact: true })
      .waitFor();
    const cuerpo = await pagina.getByRole("main").innerText();
    expect(cuerpo).not.toContain("{");
    expect(cuerpo).not.toMatch(/[A-Z]{2,}(?:_[A-Z]+)+/);
    await verificarLaPaginaDeRechazo(pagina);
    await pagina.getByRole("link", { name: "Volver", exact: true }).click();
    // «Volver» trae las fechas que se habían elegido, y la pantalla las conserva con el motivo debajo, sin tabla ni «Exportar» (DEC-PAN-151).
    await pagina.waitForURL((url) => url.pathname === "/compras/libro-iva");
    await verificarElPeriodoRechazado(
      "2025-01-01",
      "2026-12-31",
      "El período puede tener hasta 12 meses.",
    );
    // Al revés no puede decir «hasta 12 meses».
    await ir("/compras/libro-iva?desde=2026-12-01&hasta=2026-01-01");
    await verificarElPeriodoRechazado(
      "2026-12-01",
      "2026-01-01",
      "La fecha «desde» es posterior a «hasta».",
    );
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
    expect(
      await pagina
        .getByRole("navigation", { name: "Navegación principal" })
        .getByRole("link", { name: "Libro IVA Compras", exact: true })
        .count(),
    ).toBe(0);
    const respuesta = await ir("/compras/libro-iva/exportar?desde=2026-10-01&hasta=2026-10-31");
    expect(respuesta?.status()).toBeGreaterThanOrEqual(400);
    expect(respuesta?.headers()["content-disposition"]).toBeUndefined();
    await pagina.getByRole("heading", { level: 1, name: "Libro IVA Compras" }).waitFor();
    expect(await pagina.getByRole("main").innerText()).not.toContain(
      "Esta acción no está permitida",
    );
    await verificarLaPaginaDeRechazo(pagina);
    // Lo mismo en una descarga de PDF: sin permiso, la página de rechazo con la vuelta a la ficha de ese pedido.
    const pedido = randomUUID();
    const delPdf = await ir(`/compras/pedidos-de-pago/${pedido}/pdf`);
    expect(delPdf?.status()).toBe(403);
    await verificarLaPaginaDeRechazo(pagina);
    expect(
      await pagina.getByRole("link", { name: "Volver", exact: true }).getAttribute("href"),
    ).toBe(`/compras/pedidos-de-pago/${pedido}`);
  });
});
