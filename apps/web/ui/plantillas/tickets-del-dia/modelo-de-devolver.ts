import { nombreDelTipo } from "../caja/modelo-de-medios-de-pago";
import { esImporteValido } from "../cobrar/modelo-de-cobro";

/**
 * El modelo de vista de la hoja «Devolver» y de las devoluciones de la ficha del ticket (SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026). Puro: sin React ni servidor. Lo que llega es lo que entrega
 * `src/composicion/devolver-web.ts`: importes como texto decimal con moneda (nunca `number`), instantes ISO en UTC (la pantalla los muestra en hora de Argentina), el correo de quien la registró o `null`.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

export type LineaCobrada = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  medioTipo: string;
  medioNombre: string | null;
  cuentaNombre: string | null;
  /** Lo cobrado por ese par, con las correcciones de medio aplicadas. */
  cobrado: Importe;
}>;

type DevolucionDeLaFicha = Readonly<{
  devolucionId: string;
  importe: Importe;
  motivo: string | null;
  registradaEn: string;
  registradaPor: string | null;
  anulada: boolean;
}>;

export type HojaDeDevolver = Readonly<{
  cobranzaId: string;
  lineas: readonly LineaCobrada[];
  yaDevuelto: Importe;
  quedaPorDevolver: Importe;
  devoluciones: readonly DevolucionDeLaFicha[];
}>;

export type DevolucionHecha = Readonly<{
  devolucionId: string;
  quedaPorDevolver: Importe;
  efectivoNoAlcanzaba: boolean;
  yaExistia: boolean;
}>;

export type DevolucionAnulada = Readonly<{ quedaPorDevolver: Importe; yaExistia: boolean }>;

/** «Efectivo» o «Transferencia · Banco Río»: el nombre propio del medio o, sin él, el del tipo; y la cuenta si la tiene. */
export function nombreDeLaLinea(
  l: Pick<LineaCobrada, "medioTipo" | "medioNombre" | "cuentaNombre">,
): string {
  const medio = l.medioNombre ?? nombreDelTipo(l.medioTipo);
  return l.cuentaNombre === null ? medio : `${medio} · ${l.cuentaNombre}`;
}

/** ¿Escribió un importe que se manda? Forma de importe y mayor que cero; vacío o cero es «no se devuelve nada por ese medio». */
export const importeEscrito = (importe: string): boolean => esImporteValido(importe);

/** ¿Se ofrece «Devolver»? Solo en un ticket cobrado (con su cobranza) y con la hoja leída. El permiso y el tope los decide el servidor al intentar. */
export const sePuedeDevolver = (
  estado: string,
  cobranzaId: string | null,
  hoja: HojaDeDevolver | null,
): boolean => estado === "COBRADO" && cobranzaId !== null && hoja !== null;
