import { formatearCantidad, formatearImporte } from "../../patrones/formato-fiscal";

export type TextosDeLaAnotacionEnDolares = Readonly<{ totalEnDolares: string; cotizacion: string }>;

/** «Total en dólares: US$ 100,00 · Cotización: 1.050» para el detalle de una compra o un gasto anotado en dólares (DEC-COM-274); `null` si no lo está. Muestra lo guardado, no convierte nada. */
export function anotacionEnDolares(
  enDolares: Readonly<{ totalOriginal: string; cotizacion: string }> | null,
  textos: TextosDeLaAnotacionEnDolares,
): string | null {
  if (enDolares === null) return null;
  const total = formatearImporte(enDolares.totalOriginal).replace("$", "US$");
  return `${textos.totalEnDolares}: ${total} · ${textos.cotizacion}: ${formatearCantidad(enDolares.cotizacion)}`;
}
