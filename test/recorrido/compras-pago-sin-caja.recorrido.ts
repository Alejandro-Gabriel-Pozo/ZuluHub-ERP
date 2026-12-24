import { randomUUID } from "node:crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { PREFIJO_DE_NAVEGADOR } from "../../src/capacidades/autenticacion/host-de-autenticacion";
import { productoDeBase } from "../integracion/catalogo-apoyo";
import {
  claveDeCompra,
  huellaAlAzar,
  proveedorDeBase,
  recepcionDeBase,
} from "../integracion/compras-apoyo";
import { numeroUnico } from "../integracion/unicos";
import { HOST_DEL_RECORRIDO, armarMundoDelRecorrido, type MundoDelRecorrido } from "./apoyo/mundo";
import { abrirAreaDelMenu } from "./apoyo/menu";
import { vigilar, violacionesGravesDeAxe, type Vigilante } from "./apoyo/vigilante";

/**
 * «Declarar pago» SIN el módulo Caja (dueño, «10 A», 24/12/2026) en la app REAL con un navegador real y un Postgres real: desde el menú de Compras se llega a la compra, el formulario abre (antes decía «Esta función no está
 * activada»), «Efectivo» no se ofrece y una transferencia queda declarada una sola vez con un doble clic. El rechazo del efectivo armado a mano se prueba en `test/integracion/compras-pago-sin-caja.test.ts`.
 */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("recorrido de compras: declarar un pago sin el módulo Caja", () => {
  let mundo: MundoDelRecorrido;
  let navegador: Browser;
  let contexto: BrowserContext;
  let pagina: Page;
  let vigilante: Vigilante;
  let sucursal = "";
  let persona = "";
  let proveedor = "";
  let producto = "";

  /** Una compra con su factura A (total 1210,00) cargada por SQL del dueño: la línea de la factura apunta a la recepción, que es lo que ata la factura a la compra (las tablas son de solo inserción). */
  const compraConFactura = async (): Promise<{ recepcionId: string; comprobanteId: string }> => {
    const c = mundo.mundo.dueno;
    const m = { empresa: mundo.empresa, persona, sucursal };
    const recepcionId = await recepcionDeBase(c, m, proveedor, producto);
    const comprobanteId = randomUUID();
    await c.query("begin");
    try {
      await c.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
           iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Carnes del Sur', 'CON_COMPROBANTE', $5, $6, $7)`,
        [
          comprobanteId,
          mundo.empresa,
          proveedor,
          numeroUnico(),
          claveDeCompra(),
          huellaAlAzar(),
          persona,
        ],
      );
      await c.query(
        `insert into linea_de_comprobante (empresa_id, comprobante_id, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea,
           recepcion_id, linea_de_recepcion)
         values ($1, $2, 1, 'Bife de chorizo', 'kg', 10, 100, '21', 1000, 210, $3, 1)`,
        [mundo.empresa, comprobanteId, recepcionId],
      );
      // El cargo de la factura en el libro, como lo deja «Registrar» (L1): sin él el pago falla cerrado (una factura anterior al libro no se paga).
      const asiento = await c.query<{ id: string }>(
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, origen_tipo, origen_id, origen_orden, clave_idempotencia, huella, hecho_en, registrado_por)
         values ($1, $2, 'A_PAGAR', 'CARGO_DE_FACTURA_DE_COMPRA', 1210, 'compras.factura', $3, 1, $4, $5, now(), $6) returning id`,
        [mundo.empresa, proveedor, comprobanteId, claveDeCompra(), huellaAlAzar(), persona],
      );
      await c.query(
        `insert into distribucion_de_asiento (empresa_id, asiento_id, sucursal_id, importe) values ($1, $2, $3, 1210)`,
        [mundo.empresa, asiento.rows[0]?.id, sucursal],
      );
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
    return { recepcionId, comprobanteId };
  };

  beforeAll(async () => {
    if (base === null) return;
    mundo = await armarMundoDelRecorrido(base, {
      modulosAdicionales: ["catalogo", "clientes", "compras"],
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
    producto = await productoDeBase(c, mundo.empresa, {
      nombre: "Bife de chorizo",
      clase: "MATERIA_PRIMA",
    });
    const ejecutable = process.env["PEDERNAL_NAVEGADOR"];
    navegador = await chromium.launch({
      ...(ejecutable === undefined || ejecutable === "" ? {} : { executablePath: ejecutable }),
      args: ["--no-proxy-server"],
    });
    contexto = await navegador.newContext({ ignoreHTTPSErrors: true });
    await contexto.addCookies([
      ...mundo.cookies,
      {
        name: `${PREFIJO_DE_NAVEGADOR}pd_sucursal`,
        value: sucursal,
        domain: HOST_DEL_RECORRIDO,
        path: "/",
        httpOnly: true,
        secure: true,
      },
    ]);
    pagina = await contexto.newPage();
    vigilante = await vigilar(pagina, HOST_DEL_RECORRIDO);
  });
  afterAll(async () => {
    await navegador?.close();
    await mundo?.cerrar();
  });

  it("desde el menú se llega a la compra y a «Declarar pago»; «Efectivo» no está y un doble clic declara UNA transferencia", async () => {
    const { recepcionId, comprobanteId } = await compraConFactura();
    await pagina.goto(`${mundo.url}/`);
    await pagina.waitForLoadState("networkidle");
    await abrirAreaDelMenu(pagina, "Compras");
    await pagina
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: "Compras", exact: true })
      .click();
    await pagina.waitForURL(/\/compras$/);
    await pagina.locator(`a[href="/compras/${recepcionId}"]`).first().click();
    await pagina.getByRole("link", { name: "Declarar pago" }).click();
    await pagina.waitForURL(`**/compras/${recepcionId}/pago`);
    const medio = pagina.getByLabel("Medio");
    await medio.waitFor();
    const ofrecidos = await medio.locator("option").allTextContents();
    expect(ofrecidos).toContain("Transferencia");
    expect(ofrecidos).not.toContain("Efectivo");
    expect(await violacionesGravesDeAxe(pagina)).toEqual([]);
    await medio.selectOption("TRANSFERENCIA");
    await pagina.getByRole("button", { name: "Declarar pago" }).dblclick();
    await pagina.waitForURL(`**/compras/${recepcionId}`);
    const pagos = await mundo.mundo.dueno.query<{ n: string }>(
      "select count(*)::text as n from pago_de_comprobante where comprobante_id = $1 and empresa_id = $2",
      [comprobanteId, mundo.empresa],
    );
    expect(pagos.rows[0]?.n).toBe("1");
    expect(vigilante.tomar()).toEqual([]);
  });
});
