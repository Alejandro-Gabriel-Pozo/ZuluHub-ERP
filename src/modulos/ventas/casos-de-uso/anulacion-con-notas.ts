import {
  importeCero,
  importesIguales,
  restar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";

/**
 * Qué hace la anulación de una venta a cuenta según lo que las notas de crédito ya cancelaron en la cuenta del cliente (dueño, 26/12/2026: «que el mismo importe no quede a favor dos veces»):
 * - `SIN_NOTAS`: se anula como siempre (se revierten el cargo y, si está cobrada, la cobranza, y se devuelve la plata).
 * - `YA_CANCELADA`: las notas cubren todo lo que la anulación desharía: no se revierte nada en la cuenta ni se devuelve plata; lo pagado ya quedó a favor.
 * - `PARCIAL`: cubren solo una parte: no se anula (nace cerrado).
 * `porCancelar` es lo que la anulación desharía: el cargo entero si no se cobró en caja; si se cobró, lo que todavía queda por devolver.
 */
export type AnulacionSegunNotas = "SIN_NOTAS" | "YA_CANCELADA" | "PARCIAL";

export function anulacionSegunNotas(
  asignadoPorNotas: Importe,
  porCancelar: Importe,
): AnulacionSegunNotas {
  if (importesIguales(asignadoPorNotas, importeCero(ARS))) return "SIN_NOTAS";
  return restar(asignadoPorNotas, porCancelar).unidades >= 0n ? "YA_CANCELADA" : "PARCIAL";
}
