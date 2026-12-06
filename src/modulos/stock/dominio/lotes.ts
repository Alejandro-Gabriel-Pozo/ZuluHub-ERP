import { compararTexto } from "./movimiento";
import { esDisponible, type LoteParaDisponibilidad } from "./disponibilidad";

/**
 * La elección de lotes de una salida (E6 §3.2): primero el que vence antes (FEFO), después el que entró antes, después el id (orden total y
 * repetible: el mismo saldo da siempre la misma elección, así un reintento de la transacción escribe lo mismo). Puro, sobre cantidades en
 * unidades mínimas. Dos modos: ENTREGA (venta, consumo: solo lotes disponibles; lo que falta va a «sin asignar», que puede quedar negativo
 * según el control de existencia negativa, D125) y DESCARTE (merma, rotura, baja por vencimiento: nunca se bloquea por calidad ni por
 * vencimiento, D27). Previene vender un lote rechazado o vencido y dejar un lote real bajo cero.
 */
export type LoteCandidato = LoteParaDisponibilidad &
  Readonly<{
    loteId: string;
    esSinAsignar: boolean;
    /** `AAAA-MM-DD` de su primer ingreso al libro. */
    primerIngreso: string;
    /** Existencia del lote en el depósito, en unidades mínimas (el lote «sin asignar» puede ser negativo). */
    existencia: bigint;
  }>;

export type AsignacionDeLote = Readonly<{ loteId: string; unidades: bigint }>;

export type ModoDeSalida = "ENTREGA" | "DESCARTE";

/**
 * El sentido del listado: `PROXIMO_PRIMERO` es el FEFO de siempre; `LEJANO_PRIMERO` es el mismo listado al revés entre los lotes CON fecha (la diferencia de una conciliación sale del
 * vencimiento más lejano y deja el remanente con el más cercano). En los DOS sentidos los que no vencen van al final y el «sin asignar» último: un lote sin vencimiento no es «el más lejano».
 */
export type SentidoDeLosLotes = "PROXIMO_PRIMERO" | "LEJANO_PRIMERO";

/** El orden FEFO: vencimiento (los que no vencen, al final), primer ingreso, id. El «sin asignar» siempre va último. Con `LEJANO_PRIMERO` los lotes con fecha van al revés (fecha, ingreso e id). */
export function ordenarFefo<T extends LoteCandidato>(
  lotes: readonly T[],
  // Stryker disable next-line StringLiteral: cualquier valor distinto de LEJANO_PRIMERO es el orden de siempre (el default es solo legibilidad)
  sentido: SentidoDeLosLotes = "PROXIMO_PRIMERO",
): T[] {
  const signo = sentido === "LEJANO_PRIMERO" ? -1 : 1;
  return [...lotes].sort((a, b) => {
    const aparte =
      Number(a.esSinAsignar) - Number(b.esSinAsignar) ||
      Number(a.vence === null) - Number(b.vence === null);
    if (aparte !== 0) return aparte;
    return (
      signo *
      // Acá los dos tienen fecha o los dos no (los que no vencen ya quedaron al final): sin fecha vale «» y empata.
      (compararTexto(a.vence ?? "", b.vence ?? "") ||
        compararTexto(a.primerIngreso, b.primerIngreso) ||
        compararTexto(a.loteId, b.loteId))
    );
  });
}

/**
 * Reparte `unidades` (> 0) de una salida entre los lotes. Devuelve las asignaciones POSITIVAS (lo que sale de cada lote) en el orden en que
 * se toman; lo que no cubre ningún lote real va al «sin asignar» (que existe siempre para el artículo con control). `nombrado`: el lote que
 * la persona eligió (baja por vencimiento); sale primero y el resto sigue el orden común.
 */
export function elegirLotesParaSalida(
  candidatos: readonly LoteCandidato[],
  unidades: bigint,
  modo: ModoDeSalida,
  fechaDeNegocio: string,
  nombrado: string | null = null,
  // Stryker disable next-line StringLiteral: el default solo documenta; cualquier otro valor ordena como siempre
  sentido: SentidoDeLosLotes = "PROXIMO_PRIMERO",
): readonly AsignacionDeLote[] {
  if (unidades <= 0n) throw new RangeError("lotes: la cantidad a repartir es mayor que cero");
  const orden = ordenarFefo(candidatos, sentido);
  const sinAsignar = orden.find((l) => l.esSinAsignar);
  const reales = orden.filter(
    (l) => !l.esSinAsignar && (modo === "DESCARTE" || esDisponible(l, fechaDeNegocio)),
  );
  const primero = reales.find((l) => l.loteId === nombrado);
  const ordenFinal =
    primero === undefined ? reales : [primero, ...reales.filter((l) => l !== primero)];
  const asignaciones: AsignacionDeLote[] = [];
  let resto = unidades;
  for (const lote of ordenFinal) {
    if (resto === 0n) break;
    if (lote.existencia <= 0n) continue;
    // Stryker disable next-line EqualityOperator: con existencia igual al resto, tomar una u otra da lo mismo
    const toma = lote.existencia < resto ? lote.existencia : resto;
    asignaciones.push({ loteId: lote.loteId, unidades: toma });
    resto -= toma;
  }
  if (resto > 0n) {
    if (sinAsignar === undefined)
      throw new RangeError("lotes: el artículo con control no tiene lote sin asignar");
    // Un «sin asignar» con saldo a favor se consume antes de endeudarlo (es mercadería sin identificar, no deuda).
    asignaciones.push({ loteId: sinAsignar.loteId, unidades: resto });
  }
  return asignaciones;
}

/**
 * El lote que recibe un EXCEDENTE de conciliación (DEC-PRO-103): el lote real con vencimiento MÁS PRÓXIMO entre los que tienen existencia, están disponibles (liberados y no vencidos) y tienen fecha. `null` si no hay
 * ninguno: nunca se crea un lote ni una fecha, el excedente queda como inconsistencia registrada.
 */
export function elegirLoteDelExcedente(
  candidatos: readonly LoteCandidato[],
  fechaDeNegocio: string,
): string | null {
  const elegido = ordenarFefo(candidatos).find(
    (l) =>
      !l.esSinAsignar && l.vence !== null && l.existencia > 0n && esDisponible(l, fechaDeNegocio),
  );
  return elegido === undefined ? null : elegido.loteId;
}

/** La suma de lo asignado: siempre es la cantidad pedida (invariante que la base repite con `Σ saldo_de_lote = saldo_de_stock`). */
export const sumaDeAsignaciones = (asignaciones: readonly AsignacionDeLote[]): bigint =>
  asignaciones.reduce((s, a) => s + a.unidades, 0n);
