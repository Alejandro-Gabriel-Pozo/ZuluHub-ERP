import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cotizarLaCompra,
  registrarLaCompra,
  type DependenciasDeComprarWeb,
  type DependenciasDeRegistrarCompraWeb,
} from "../../src/composicion/comprar-web";
import { nuevoId } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";

/**
 * E1-01: «Entra a tu stock» solo cuando de verdad entra. La cotización de «Nueva compra» dice por renglón si entra al stock (`entraAlStock`) con la MISMA pregunta que hace el alta al guardar (artículo controlado y
 * activo con el módulo de stock operando), así lo que se ve antes de guardar es lo que pasa: una materia prima SIN control de stock se compra (queda la compra y su costo) y no mueve existencias, y la
 * cotización lo dice. Mirar no escribe. Una empresa no ve el control de la otra. La misma compra repetida no duplica la entrada y dos compras a la vez del mismo producto suman las dos.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("composición web: «entra al stock» de la cotización", () => {
  let c: MontajeDeCompras;
  let dc: DependenciasDeComprarWeb;
  let d: DependenciasDeRegistrarCompraWeb;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    dc = { consultas: () => c.consultas, respuesta: { registrar: () => undefined } };
    d = { casosDeUso: () => c.casos, respuesta: { registrar: () => undefined } };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una materia prima CONTROLADA (con artículo y depósito) y otra SIN control (producto sin artículo): el caso que mostraba «Entra a tu stock» sin mover nada. */
  const armar = async (x: EscenarioDeCompras) => {
    const deposito = await c.deposito(x);
    const controlada = await c.articulo(x, { unidadBase: "KILOGRAMO", dimension: "MASA" });
    const sinControl = await c.producto(x.empresa, {
      unidadBase: "KILOGRAMO",
      dimension: "MASA",
      clase: "MATERIA_PRIMA",
    });
    const proveedor = await c.proveedor(x.operador);
    return { deposito, controlada, sinControl, proveedor };
  };
  const renglon = (productoId: string, extra: Record<string, unknown> = {}) => ({
    productoId,
    unidadDeCompraId: "KILOGRAMO",
    cantidad: "20",
    precioPor: "UNIDAD",
    unidadDePrecioId: "KILOGRAMO",
    precio: "1500",
    ...extra,
  });
  const entraSegunLaCotizacion = async (x: EscenarioDeCompras, productoId: string) => {
    const r = await cotizarLaCompra(dc, x.operador, { renglones: [renglon(productoId)] });
    expect(r.ok).toBe(true);
    return r.ok ? r.dato.renglones[0]?.entraAlStock : undefined;
  };

  it("la cotización dice que entra al stock solo para el producto controlado; el otro se cotiza igual (importe y costo) y dice que no entra", async () => {
    const x = await c.escenario();
    const m = await armar(x);
    expect(await entraSegunLaCotizacion(x, m.controlada.producto)).toBe(true);
    const r = await cotizarLaCompra(dc, x.operador, { renglones: [renglon(m.sinControl)] });
    expect(r).toMatchObject({
      ok: true,
      dato: {
        total: "30000.00",
        renglones: [
          {
            entraAlStock: false,
            cantidadEnStock: "20.0000",
            importe: "30000.00",
            costoPorUnidadDeStock: "1500.000000",
          },
        ],
      },
    });
  });

  it("lo que dice la cotización es lo que pasa al guardar: el controlado mueve el stock y el sin control no genera ningún movimiento (y la compra queda)", async () => {
    const x = await c.escenario();
    const m = await armar(x);
    const comprar = (productoId: string) =>
      registrarLaCompra(d, x.operador, x.sucursal, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        renglones: [renglon(productoId)],
      });
    expect(await comprar(m.sinControl)).toMatchObject({ ok: true });
    expect(
      await c.contar("select count(*) as n from movimiento_de_stock where deposito_id = $1", [
        m.deposito,
      ]),
    ).toBe(0);
    expect(
      await c.contar(
        "select count(*) as n from linea_de_recepcion where empresa_id = $1 and producto_id = $2 and movimiento_id is null",
        [x.empresa, m.sinControl],
      ),
    ).toBe(1);
    expect(await comprar(m.controlada.producto)).toMatchObject({ ok: true });
    expect(await c.existencia(m.deposito, m.controlada.articulo)).toBe("20.0000");
  });

  it("cotizar es una lectura: no escribe ni mueve nada, también con el sin control", async () => {
    const x = await c.escenario();
    const m = await armar(x);
    await entraSegunLaCotizacion(x, m.sinControl);
    await entraSegunLaCotizacion(x, m.controlada.producto);
    expect(
      await c.contar("select count(*) as n from recepcion where empresa_id = $1", [x.empresa]),
    ).toBe(0);
    expect(
      await c.contar("select count(*) as n from movimiento_de_stock where deposito_id = $1", [
        m.deposito,
      ]),
    ).toBe(0);
  });

  it("AISLAMIENTO: el producto controlado de otra empresa no existe para esta (rechazo genérico) y su control no se filtra", async () => {
    const x = await c.escenario();
    const otra = await c.escenario();
    const ajena = await armar(otra);
    const r = await cotizarLaCompra(dc, x.operador, {
      renglones: [renglon(ajena.controlada.producto)],
    });
    expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });
  });

  it("IDEMPOTENCIA: la misma compra del producto SIN control repetida es una sola compra y sigue sin mover stock", async () => {
    const x = await c.escenario();
    const m = await armar(x);
    const pedido = {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      renglones: [renglon(m.sinControl)],
    };
    const primera = await registrarLaCompra(d, x.operador, x.sucursal, pedido);
    const segunda = await registrarLaCompra(d, x.operador, x.sucursal, pedido);
    expect(primera).toMatchObject({ ok: true, dato: { yaExistia: false } });
    expect(segunda).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(
      await c.contar("select count(*) as n from recepcion where empresa_id = $1", [x.empresa]),
    ).toBe(1);
    expect(
      await c.contar("select count(*) as n from movimiento_de_stock where deposito_id = $1", [
        m.deposito,
      ]),
    ).toBe(0);
  });

  it("CONCURRENCIA: dos compras a la vez del mismo producto controlado suman las dos; del mismo producto sin control, las dos quedan y el stock sigue en cero", async () => {
    const x = await c.escenario();
    const m = await armar(x);
    const comprar = (productoId: string) =>
      registrarLaCompra(d, x.operador, x.sucursal, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        renglones: [renglon(productoId, { cantidad: "3" })],
      });
    const rs = await Promise.all([
      comprar(m.controlada.producto),
      comprar(m.controlada.producto),
      comprar(m.sinControl),
      comprar(m.sinControl),
    ]);
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(await c.existencia(m.deposito, m.controlada.articulo)).toBe("6.0000");
    expect(
      await c.contar(
        "select count(*) as n from linea_de_recepcion where empresa_id = $1 and producto_id = $2 and movimiento_id is null",
        [x.empresa, m.sinControl],
      ),
    ).toBe(2);
  });
  it("la consulta de control lista las materias primas existentes SIN control de stock con lo comprado en compras recibidas, y no a las controladas; es de solo lectura", async () => {
    const x = await c.escenario();
    const m = await armar(x);
    await registrarLaCompra(d, x.operador, x.sucursal, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      renglones: [renglon(m.sinControl, { cantidad: "20" })],
    });
    await registrarLaCompra(d, x.operador, x.sucursal, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      renglones: [renglon(m.controlada.producto, { cantidad: "7" })],
    });
    const sql = readFileSync(
      new URL(
        "../../arquitectura/consultas-de-control/e1-01-materias-primas-sin-control-de-stock.sql",
        import.meta.url,
      ),
      "utf8",
    );
    // Con la conexión del dueño de la base de ESTE montaje, dentro de una transacción de solo lectura: si la consulta escribiera algo, la base lo rechazaría.
    await c.dueno.query("BEGIN TRANSACTION READ ONLY");
    try {
      const { rows } = await c.dueno.query<Record<string, string>>(sql);
      const deEstaEmpresa = rows.filter((f) => f["empresa_id"] === x.empresa);
      expect(deEstaEmpresa).toHaveLength(1);
      expect(deEstaEmpresa[0]).toMatchObject({
        producto_id: m.sinControl,
        unidad_base: "KILOGRAMO",
        producto_activo: true,
        compras_recibidas: "1",
        cantidad_comprada_en_compras_recibidas: "20.0000",
      });
    } finally {
      await c.dueno.query("ROLLBACK");
    }
  });
});
