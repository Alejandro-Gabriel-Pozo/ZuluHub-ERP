import { nombreDelTipo } from "../caja/modelo-de-medios-de-pago";
import type { DevolucionAlAnular } from "../cobrar/modelo-de-anular";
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

type LineaConResto = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  medioTipo: string;
  medioNombre: string | null;
  cuentaNombre: string | null;
  /** Lo que devuelve anular el ticket por ese par (calculado por el servidor). */
  importe: Importe;
}>;

/** Un medio activo que «Devolver» ofrece además de los del cobro (VFCP-10), con las cuentas de la sucursal que admite. */
export type MedioParaDevolver = Readonly<{
  medioDePagoId: string;
  medioTipo: string;
  medioNombre: string | null;
  cuentas: readonly Readonly<{ cuentaDeCobroId: string; nombre: string }>[];
}>;

export type HojaDeDevolver = Readonly<{
  cobranzaId: string;
  /** VFCP-10: cualquier medio activo con sus cuentas (el servidor valida el par y el tope al devolver). */
  medios: readonly MedioParaDevolver[];
  lineas: readonly LineaCobrada[];
  /** VFCP-9: lo que devuelve anular el ticket, por medio; `null` si no se puede calcular sin ambigüedad. */
  resto: readonly LineaConResto[] | null;
  /** VFCP-9: la única caja abierta de la sucursal de trabajo, o `null`. */
  caja: Readonly<{ cajaId: string; nombre: string }> | null;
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

/** El nombre de un medio ofrecido: el propio o, sin él, el de su tipo. */
export const nombreDelMedioParaDevolver = (
  m: Pick<MedioParaDevolver, "medioTipo" | "medioNombre">,
) => m.medioNombre ?? nombreDelTipo(m.medioTipo);

/** ¿Escribió un importe que se manda? Forma de importe y mayor que cero; vacío o cero es «no se devuelve nada por ese medio». */
export const importeEscrito = (importe: string): boolean => esImporteValido(importe);

/** ¿Se ofrece «Devolver»? Solo en un ticket cobrado (con su cobranza) y con la hoja leída. El permiso y el tope los decide el servidor al intentar. */
export const sePuedeDevolver = (
  estado: string,
  cobranzaId: string | null,
  hoja: HojaDeDevolver | null,
): boolean => estado === "COBRADO" && cobranzaId !== null && hoja !== null;

/**
 * La hoja de anular de un ticket COBRADO en la ficha (VFCP-9): `null` si no queda nada por devolver (ya se devolvió todo por «Devolver»: se anula con la hoja de siempre, sin mover caja); si no, la caja, lo ya
 * devuelto y el resto por medio que calculó el servidor.
 */
export function devolucionAlAnularDeLaHoja(hoja: HojaDeDevolver): DevolucionAlAnular | null {
  if (!importeEscrito(hoja.quedaPorDevolver.monto)) return null;
  return {
    caja: hoja.caja,
    yaDevuelto: importeEscrito(hoja.yaDevuelto.monto) ? hoja.yaDevuelto : null,
    total: hoja.quedaPorDevolver,
    lineas:
      hoja.resto === null
        ? null
        : hoja.resto.map((l) => ({
            clave: `${l.medioDePagoId}:${l.cuentaDeCobroId ?? ""}`,
            rotulo: nombreDeLaLinea(l),
            importe: l.importe,
          })),
  };
}
