import { randomUUID } from "node:crypto";
import { nuevoId, valorDe } from "./clientes-apoyo";
import type { EscenarioDeCompras, MontajeDeCompras } from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Armado compartido de las pruebas del pago a cuenta (CP-2a): una empresa con proveedor, punto de venta y rubro, gastos de monto conocido ya registrados (la factura más simple: no toca stock) y lecturas directas del libro y de las
 * tablas del pago para comprobar lo que quedó. Todo pasa por los casos de uso reales y la base real.
 */
export type MundoDePagos = Readonly<{
  e: EscenarioDeCompras;
  proveedor: string;
  rubro: string;
  cuit: string;
}>;

export const armarMundo = async (c: MontajeDeCompras): Promise<MundoDePagos> => {
  const e = await c.escenario();
  const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
  valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
  const rubro = valorDe(
    await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
  ).rubro.id;
  return { e, proveedor, rubro, cuit: cuitUnico() };
};

/** Un gasto «a pagar» por `total` (el neto es total / 1,21: se arma para que cierre). Por defecto, todo a la sucursal de la casa central. */
export const gastoDe = async (
  c: MontajeDeCompras,
  m: MundoDePagos,
  neto: string,
  total: string,
  opciones: Readonly<{
    imputaciones?: readonly Readonly<{ sucursalId: string; porcentaje: string }>[];
    vencimientoDePago?: string;
  }> = {},
): Promise<string> =>
  valorDe(
    await c.casos.registrarGasto(m.e.gerente, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      gasto: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-15",
        vencimientoDePago: opciones.vencimientoDePago ?? "2026-11-15",
        renglones: [{ rubroId: m.rubro, neto, alicuota: "21" }],
        percepciones: null,
        totalSegunFactura: total,
        cuitDelProveedor: m.cuit,
        imputaciones: opciones.imputaciones ?? [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      },
    }),
  ).comprobanteId;

/** Un pedido de pago a cuenta por transferencia. */
export const pagoACuenta = (
  m: MundoDePagos,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  clave: nuevoId(),
  proveedorId: m.proveedor,
  fechaDePago: "2026-10-11",
  medios: [{ medio: "TRANSFERENCIA", importe: "1000.00" }],
  imputaciones: [],
  ...extra,
});

export const retencion = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  tipo: "GANANCIAS",
  importe: "100.00",
  ...extra,
});

/** Las lecturas que usan casi todas las pruebas, ligadas a un montaje. */
export function lecturas(c: MontajeDeCompras) {
  const saldo = async (m: MundoDePagos): Promise<string> =>
    (
      await c.filas<{ s: string }>(
        "select saldo::text as s from saldo_de_parte where parte_id = $1 and sentido = 'A_PAGAR'",
        [m.proveedor],
      )
    )[0]?.s ?? "0.00";
  /** Lo pendiente de un comprobante en el libro (tope menos imputado), 0 si no tiene cargo. */
  const pendiente = async (comprobanteId: string): Promise<string> =>
    (
      await c.filas<{ p: string }>(
        `select (s.tope - s.importe_imputado)::text as p
           from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
          where a.origen_id = $1 and a.origen_tipo in ('compras.factura', 'compras.nota') and a.anula_a is null`,
        [comprobanteId],
      )
    )[0]?.p ?? "0.00";
  /** Los asientos de un pago a cuenta: orden, clase, importe e imputado, en orden. */
  const asientosDelPago = (pagoId: string) =>
    c.filas<{
      orden: number;
      clase: string;
      importe: string;
      naturaleza: string;
      imputado: string;
    }>(
      `select a.origen_orden as orden, a.clase, a.importe::text as importe, a.naturaleza, coalesce(s.importe_imputado, 0)::text as imputado
         from asiento_de_saldo a left join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
        where a.origen_tipo = 'compras.pago_a_proveedor' and a.origen_id = $1 order by a.naturaleza desc, a.origen_orden`,
      [pagoId],
    );
  const cuantos = (tabla: string, donde: string, args: readonly unknown[]) =>
    c.contar(`select count(*) as n from ${tabla} where ${donde}`, [...args]);
  return { saldo, pendiente, asientosDelPago, cuantos };
}
