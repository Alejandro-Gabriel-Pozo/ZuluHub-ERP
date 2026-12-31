import { fechaCivilDesdeTexto, sumarDiasCiviles } from "../../../primitivas/tiempo/fecha-civil";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/** El período más largo que se pide de una vez, en días (contando los dos extremos). */
export const DIAS_MAXIMOS_DEL_INFORME = 92;

export type ErrorDePeriodo =
  "FECHA_DESDE_INVALIDA" | "FECHA_HASTA_INVALIDA" | "PERIODO_INVERTIDO" | "PERIODO_DEMASIADO_LARGO";

/** El período de los informes de ventas («Anulaciones» y «Cortesías»). Cada error que la persona puede corregir sale con su nombre (DEC-PAN-122). */
export function periodoDelInforme(
  entrada: Readonly<{ desde: string; hasta: string }>,
): Resultado<Readonly<{ desde: FechaCivil; hasta: FechaCivil }>, ErrorDePeriodo> {
  const desde = fechaCivilDesdeTexto(entrada.desde);
  if (!desde.ok) return err("FECHA_DESDE_INVALIDA" as const);
  const hasta = fechaCivilDesdeTexto(entrada.hasta);
  if (!hasta.ok) return err("FECHA_HASTA_INVALIDA" as const);
  if (hasta.valor < desde.valor) return err("PERIODO_INVERTIDO" as const);
  const tope = sumarDiasCiviles(desde.valor, DIAS_MAXIMOS_DEL_INFORME - 1);
  if (!tope.ok || hasta.valor > tope.valor) return err("PERIODO_DEMASIADO_LARGO" as const);
  return ok({ desde: desde.valor, hasta: hasta.valor });
}
