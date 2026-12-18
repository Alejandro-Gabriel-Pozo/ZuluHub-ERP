import { importeCero, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  repartoDelGasto,
  type ErrorDeRepartoDelGasto,
  type ImputacionPedida,
} from "./reparto-del-gasto";

/**
 * LO QUE LE TOCA A CADA SUCURSAL DE UN PEDIDO DE PAGO (tramo 2 del circuito de pagos a proveedores). Cálculo puro de dinero: centavos enteros, sin reloj ni azar.
 * Cada factura del pedido reparte SU importe pedido entre las sucursales con el reparto con que se cargó, con la regla del gasto (`repartoDelGasto`: el piso en centavos y TODO el sobrante del redondeo
 * a la primera del orden fijo; DEC-COM-176 / decisión del dueño del 21/11/2026); después se suma por sucursal. Una regla, un lugar: este archivo no redondea, solo suma lo que reparte el gasto.
 * Una factura sin reparto lleva una sola imputación al 100 % (su sucursal, o `null` = administración central). Las partes salen en el orden fijo del gasto (sucursal ascendente, `null` al final) y suman
 * EXACTO el total pedido. Previene: que el mail diga «le toca a cada sucursal» con centavos que no cierran con el total del pedido.
 */
export type FacturaDelPedido = Readonly<{
  comprobanteId: string;
  /** Lo que se pide pagar de esta factura (mayor que cero). */
  pedido: Importe;
  imputaciones: readonly ImputacionPedida[];
}>;

export type ParteDelPedido = Readonly<{
  sucursalId: string | null;
  total: Importe;
}>;

export type ErrorDeRepartoDelPedido = ErrorDeRepartoDelGasto | "PEDIDO_INVALIDO";

// Stryker disable next-line StringLiteral: nombre interno del único concepto que se reparte; no sale del cálculo y el reparto no lo distingue.
const CONCEPTO = "pedido";

/** El orden fijo del gasto: sucursal ascendente y «sin sucursal» al final (las claves del mapa no se repiten, así que nunca son iguales). */
const comparar = (a: string | null, b: string | null): number => {
  // Stryker disable next-line ConditionalExpression,EqualityOperator: equivalentes; las claves no se repiten (no hay empate) y comparar `null` con un texto con `<` también da «falso» (el mismo 1).
  return a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;
};

export function repartoDelPedido(
  facturas: readonly FacturaDelPedido[],
): Resultado<readonly ParteDelPedido[], ErrorDeRepartoDelPedido> {
  const primera = facturas[0];
  if (primera === undefined) return err("PEDIDO_INVALIDO");
  if (new Set(facturas.map((f) => f.comprobanteId)).size !== facturas.length) {
    return err("PEDIDO_INVALIDO");
  }
  const moneda = primera.pedido.moneda;
  const porSucursal = new Map<string | null, Importe>();
  for (const factura of facturas) {
    if (factura.pedido.unidades <= 0n) {
      return err("PEDIDO_INVALIDO");
    }
    const reparto = repartoDelGasto(
      [{ concepto: CONCEPTO, importe: factura.pedido }],
      factura.imputaciones,
    );
    if (!reparto.ok) return err(reparto.error);
    for (const parte of reparto.valor) {
      const antes = porSucursal.get(parte.sucursalId) ?? importeCero(moneda);
      porSucursal.set(parte.sucursalId, sumar(antes, parte.total));
    }
  }
  return ok(
    [...porSucursal.entries()]
      .map(([sucursalId, total]) => ({ sucursalId, total }))
      .sort((a, b) => comparar(a.sucursalId, b.sucursalId)),
  );
}
