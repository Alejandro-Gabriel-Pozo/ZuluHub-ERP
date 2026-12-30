import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import type { Importe } from "../../../primitivas/dinero/importe";
import { porcentajeDeImporte } from "../../../primitivas/dinero/monto-exacto";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

/** Un tramo de la política de cancelación: con al menos `horasAntes` de aviso se devuelve ese porcentaje de la seña. */
export type TramoDeCancelacion = Readonly<{ horasAntes: number; porcentajeQueSeDevuelve: number }>;

/**
 * La de fábrica (DEC-RES-130): con menos de 48 horas hasta la hora de entrada se retiene la seña entera. SUPUESTO (DEC-RES-150): «la seña entera» a confirmar por el dueño. La de cada sucursal llega
 * con la 0313.
 */
export const POLITICA_DE_CANCELACION_DE_FABRICA: readonly TramoDeCancelacion[] = [
  { horasAntes: 48, porcentajeQueSeDevuelve: 100 },
  { horasAntes: 0, porcentajeQueSeDevuelve: 0 },
];

/**
 * Cuánto se propone retener de lo que queda de la seña: el tramo de mayor aviso que se cumple; sin ninguno (no se presentó, o ya pasó la hora), no se devuelve nada. El retenido va al centavo, mitad
 * hacia arriba, y la devolución es el resto (SUPUESTO (DEC-RES-150), el criterio de centavos de A-122). Nunca pasa lo que queda.
 */
export function retencionPropuesta(
  politica: readonly TramoDeCancelacion[],
  horasDeAviso: number,
  libre: Importe,
): Importe {
  const tramo = [...politica]
    .sort((a, b) => b.horasAntes - a.horasAntes)
    .find((t) => horasDeAviso >= t.horasAntes);
  const retiene = porcentajeDesdeTexto(String(100 - (tramo?.porcentajeQueSeDevuelve ?? 0)));
  return redondear(porcentajeDeImporte(libre, retiene), POLITICA_VIGENTE);
}
