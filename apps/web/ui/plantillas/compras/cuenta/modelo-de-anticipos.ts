import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
  type Importe,
} from "../../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../../src/primitivas/dinero/moneda";
import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";

/**
 * El modelo de vista de aplicar y deshacer anticipos (Compras CP-2c-2). Puro: sin React ni servidor. Los importes llegan como texto decimal y las cuentas (sumar lo abierto de cada pago, el importe que se sugiere) son exactas, con
 * enteros y las primitivas de dinero, nunca con `number`. La cuenta definitiva (cuánto se puede aplicar, el orden de los asientos, el alcance) la hace el servidor al aplicar: acá solo se ofrece y se sugiere. Previene: una suma de
 * centavos hecha con decimales flotantes y un anticipo ofrecido que ya no tiene nada para aplicar.
 */

/** Un asiento abierto del saldo a favor, como lo entrega la consulta (uno por el anticipo y uno por cada retención abierta). */
export type AsientoDeAnticipo = Readonly<{
  pagoId: string;
  fechaDePago: string;
  /** Texto decimal en pesos: lo que ese asiento todavía tiene para aplicar. */
  pendiente: string;
}>;

export type AnticipoParaAplicar = Readonly<{
  pagoId: string;
  /** La fecha del pago con formato. */
  fecha: string;
  /** Lo que todo el pago tiene para aplicar, texto decimal canónico. */
  pendiente: string;
  /** Lo mismo, con formato («$ 1.000,00»). */
  pendienteConFormato: string;
}>;

const importe = (texto: string) => importeDesdeTexto(ARS, texto);

/**
 * Los anticipos con algo para aplicar, UNO por pago (el anticipo y sus retenciones abiertas suman en un solo renglón: el servidor toma los asientos en orden), del más antiguo al más nuevo. Lo que no tiene nada pendiente no
 * se ofrece.
 */
export function anticiposParaAplicar(
  asientos: readonly AsientoDeAnticipo[],
): readonly AnticipoParaAplicar[] {
  const porPago = new Map<string, { fecha: string; total: Importe }>();
  for (const a of asientos) {
    const previo = porPago.get(a.pagoId);
    porPago.set(a.pagoId, {
      fecha: a.fechaDePago,
      total: sumar(previo?.total ?? importeCero(ARS), importe(a.pendiente)),
    });
  }
  return [...porPago.entries()]
    .filter(([, v]) => v.total.unidades > 0n)
    .sort(([ia, a], [ib, b]) =>
      a.fecha !== b.fecha ? (a.fecha < b.fecha ? -1 : 1) : ia < ib ? -1 : ia > ib ? 1 : 0,
    )
    .map(([pagoId, v]) => {
      const pendiente = importeATexto(v.total);
      return {
        pagoId,
        fecha: formatearFecha(v.fecha),
        pendiente,
        pendienteConFormato: formatearImporte(pendiente),
      };
    });
}

/** El importe que se sugiere al aplicar: el MENOR entre lo que tiene el anticipo y lo que le falta a la factura (texto decimal canónico); si alguno no es un importe, vacío. */
export function importeSugerido(delAnticipo: string, delComprobante: string): string {
  try {
    const a = importe(delAnticipo);
    const b = importe(delComprobante);
    const menor = a.unidades < b.unidades ? a : b;
    return menor.unidades > 0n ? importeATexto(menor) : "";
  } catch {
    return "";
  }
}

/** Un importe escrito es válido para aplicar: texto decimal mayor que cero. El tope lo vuelve a poner el servidor. */
export function importeDeAplicacionListo(texto: string): boolean {
  try {
    return texto.trim() !== "" && importe(texto).unidades > 0n;
  } catch {
    return false;
  }
}
