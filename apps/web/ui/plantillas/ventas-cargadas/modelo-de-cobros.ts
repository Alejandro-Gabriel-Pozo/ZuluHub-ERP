import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  centavosDeUnImporte,
  importeATextoDeCentavos,
} from "../../../../../src/primitivas/comprobante-fiscal/desglose";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { rotuloDelMedio } from "../caja/modelo-de-la-caja";

/**
 * El modelo del selector de cobros (CVC-3). Puro: sin React ni servidor. Dinero en centavos enteros (`bigint`), nunca `number`. Dice cuánto de cada cobro cubre la factura y arma cómo se lee cada uno. Es una
 * VISTA y el pedido: la base vuelve a comprobar el importe disponible de cada cobro y que lo vinculado no pase del total (DEC-CVC-058 y 059), así que esta cuenta es ayuda, no autoridad.
 */

export const MAXIMO_DE_COBROS = 50;

type DatosDelCobro = Readonly<{
  cobroId: string;
  tipo: "TICKET" | "INGRESO_DE_DINERO" | "OTRO";
  ticketNumero: number | null;
  caja: string;
  registradoEn: string;
  medioTipo: string | null;
  medioNombre: string | null;
  importe: string;
}>;

/** Un cobro que ofrece el selector. */
export type CobroDelSelector = DatosDelCobro &
  Readonly<{
    disponible: string | null;
    vinculadoA: Readonly<{ comprobanteId: string; puntoNumero: number; numero: number }> | null;
  }>;

/** Un cobro ya elegido: `tope` es lo más que de él se puede cubrir. */
export type CobroElegido = DatosDelCobro & Readonly<{ tope: string }>;

export type FiltroDelSelector = Readonly<{
  tipo: string;
  desde: string;
  hasta: string;
  buscar: string;
  /** Solo estos cobros: para volver a mirar los ya elegidos. */
  cobroIds?: readonly string[] | undefined;
}>;

export type PaginaDeCobros = Readonly<{
  cobros: readonly CobroDelSelector[];
  siguiente: Readonly<{ registradoEn: string; id: string }> | null;
}>;
export type ResultadoDeCobros = PaginaDeCobros & Readonly<{ error: ErrorPublico | null }>;
export type ResultadoDeVinculo = Readonly<{ error: ErrorPublico | null }>;

export type BuscarCobros = (
  filtro: FiltroDelSelector,
  despuesDe: PaginaDeCobros["siguiente"],
) => Promise<ResultadoDeCobros>;

/** Los centavos de un importe de la base o del formulario; el cero vale cero. Uno que no se entiende es cero: nunca se inventa plata. */
export const centavos = (importe: string): bigint => centavosDeUnImporte(importe) ?? 0n;

export const elegidoDe = (c: CobroDelSelector): CobroElegido => ({
  cobroId: c.cobroId,
  tipo: c.tipo,
  ticketNumero: c.ticketNumero,
  caja: c.caja,
  registradoEn: c.registradoEn,
  medioTipo: c.medioTipo,
  medioNombre: c.medioNombre,
  importe: c.importe,
  tope: c.disponible ?? c.importe,
});

/**
 * Los elegidos que se pueden vincular todavía, según lo que se acaba de leer: sale el que ya no está (anulado, devuelto entero) o se lo llevó otra factura; el que queda toma el disponible de ahora.
 * `propioDe`: al corregir, los de esa factura siguen siendo suyos.
 */
export function losQueSiguenDisponibles(
  elegidos: readonly CobroElegido[],
  ahora: readonly CobroDelSelector[],
  propioDe: string | null,
): readonly CobroElegido[] {
  const porId = new Map(ahora.map((c) => [c.cobroId, c]));
  return elegidos.flatMap((e) => {
    const c = porId.get(e.cobroId);
    if (c === undefined) return [];
    if (c.vinculadoA !== null && c.vinculadoA.comprobanteId !== propioDe) return [];
    return [{ ...e, tope: c.disponible ?? e.tope }];
  });
}

export type Cubierto = Readonly<{ cobroId: string; importeCubierto: string }>;

export type Reparto = Readonly<{
  /** Lo que cubre cada cobro que aporta algo, en el orden en que se eligieron: es lo que viaja. */
  cubiertos: readonly Cubierto[];
  /** Lo que cubre cada cobro elegido (también «0.00»). */
  porCobro: ReadonlyMap<string, string>;
  suma: string;
  /** Lo que falta cubrir después de estos cobros. */
  diferencia: string;
}>;

/** Cada cobro cubre su tope hasta completar lo que `falta` de la factura, en el orden en que se eligieron (DEC-CVC-059: lo que sobra de un cobro queda sin facturar). */
export function repartir(falta: string, elegidos: readonly CobroElegido[]): Reparto {
  let queda = centavos(falta);
  let suma = 0n;
  const cubiertos: Cubierto[] = [];
  const porCobro = new Map<string, string>();
  for (const cobro of elegidos) {
    const tope = centavos(cobro.tope);
    const cubre = tope < queda ? tope : queda;
    queda -= cubre;
    suma += cubre;
    const escrito = importeATextoDeCentavos(cubre);
    porCobro.set(cobro.cobroId, escrito);
    if (cubre > 0n) cubiertos.push({ cobroId: cobro.cobroId, importeCubierto: escrito });
  }
  return {
    cubiertos,
    porCobro,
    suma: importeATextoDeCentavos(suma),
    diferencia: importeATextoDeCentavos(queda),
  };
}

/** La suma de unos importes, en centavos enteros. */
export const sumar = (importes: readonly string[]): string =>
  importeATextoDeCentavos(importes.reduce((total, i) => total + centavos(i), 0n));

/** Lo que falta cubrir de una factura con `yaCubierto` (nunca menos que cero). */
export function loQueFalta(total: string, yaCubierto: string): string {
  const falta = centavos(total) - centavos(yaCubierto);
  return importeATextoDeCentavos(falta > 0n ? falta : 0n);
}

export type TextosDelRotulo = Readonly<{
  ingresoDeDinero: string;
  /** Con el marcador `{numero}`. */
  ticketNumero: string;
}>;

/** «Ticket 1842 · Caja 1 · 12/12/2026 11:30»; de un cobro que no es ni ticket ni ingreso de dinero, solo la caja y la hora. */
export function tituloDelCobro(c: DatosDelCobro, textos: TextosDelRotulo): string {
  const tipo =
    c.tipo === "TICKET" && c.ticketNumero !== null
      ? textos.ticketNumero.replace("{numero}", String(c.ticketNumero))
      : c.tipo === "INGRESO_DE_DINERO"
        ? textos.ingresoDeDinero
        : null;
  return [tipo, c.caja, fechaYHoraParaMostrar(c.registradoEn)]
    .filter((x) => x !== null)
    .join(" · ");
}

export const medioDelCobro = (
  c: Pick<DatosDelCobro, "medioTipo" | "medioNombre">,
): string | null => (c.medioTipo === null ? null : rotuloDelMedio(c.medioTipo, c.medioNombre));

/** El medio que sale de los cobros: los distintos, en orden. */
export const medioDeLosCobros = (
  cobros: readonly Pick<DatosDelCobro, "medioTipo" | "medioNombre">[],
): string => [...new Set(cobros.map(medioDelCobro).filter((m) => m !== null))].join(" · ");
