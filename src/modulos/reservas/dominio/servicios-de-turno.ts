import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/** Las reglas puras de un servicio de turno y del reparto de «cualquiera». Sin reloj, sin azar y sin I/O. */

/** SUPUESTO (DEC-RES-211): un turno, y por eso un servicio, no dura más de un día. */
export const MAXIMO_DE_MINUTOS_DE_UN_SERVICIO = 24 * 60;

/** Lo que se sugiere cobrar de seña al agendar (DEC-RES-214): un fijo en pesos, un porcentaje del precio o nada. No retiene ni cobra. */
export type SenaDeServicio =
  | Readonly<{ tipo: "FIJA"; importe: string }>
  | Readonly<{ tipo: "PORCENTAJE"; porcentaje: number }>
  | null;

export function duracionDeServicio(minutos: unknown): Resultado<number, "DURACION_INVALIDA"> {
  return typeof minutos === "number" &&
    Number.isInteger(minutos) &&
    minutos >= 1 &&
    minutos <= MAXIMO_DE_MINUTOS_DE_UN_SERVICIO
    ? ok(minutos)
    : err("DURACION_INVALIDA");
}

export function senaDeServicio(
  sena: unknown,
): Resultado<SenaDeServicio, "SENA_DE_SERVICIO_INVALIDA"> {
  if (sena === null || sena === undefined) return ok(null);
  const s = sena as Readonly<{ tipo?: unknown; importe?: unknown; porcentaje?: unknown }>;
  if (s.tipo === "PORCENTAJE") {
    const p = s.porcentaje;
    return typeof p === "number" && Number.isInteger(p) && p >= 1 && p <= 100
      ? ok({ tipo: "PORCENTAJE", porcentaje: p })
      : err("SENA_DE_SERVICIO_INVALIDA");
  }
  // 16 enteros y 2 decimales: lo que entra en `numeric(18,2)`.
  if (
    s.tipo === "FIJA" &&
    typeof s.importe === "string" &&
    /^\d{1,16}(\.\d{1,2})?$/.test(s.importe)
  ) {
    const importe = importeDesdeTexto(ARS, s.importe);
    return importe.unidades > 0n
      ? ok({ tipo: "FIJA", importe: importeATexto(importe) })
      : err("SENA_DE_SERVICIO_INVALIDA");
  }
  return err("SENA_DE_SERVICIO_INVALIDA");
}

export type CandidatoDeReparto = Readonly<{
  recursoId: string;
  ultimaAsignacionEn: Date;
  orden: number;
}>;

/** «Cualquiera» (DEC-RES-213): el que hace más que no recibe un turno; a igualdad, menor orden y después id. */
export function enOrdenDeReparto<T extends CandidatoDeReparto>(candidatos: readonly T[]): T[] {
  return [...candidatos].sort(
    (a, b) =>
      a.ultimaAsignacionEn.getTime() - b.ultimaAsignacionEn.getTime() ||
      a.orden - b.orden ||
      a.recursoId.localeCompare(b.recursoId),
  );
}
