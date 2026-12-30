import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import type { Importe } from "../../../primitivas/dinero/importe";
import { porcentajeDeImporte } from "../../../primitivas/dinero/monto-exacto";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

/** Un tramo de la política de cancelación: con al menos `horasAntes` de aviso se devuelve ese porcentaje de la seña. */
export type TramoDeCancelacion = Readonly<{ horasAntes: number; porcentajeQueSeDevuelve: number }>;

/**
 * La de fábrica (DEC-RES-130): con menos de 48 horas hasta la hora de entrada se retiene la seña entera. SUPUESTO (DEC-RES-150): «la seña entera» a confirmar por el dueño. Cada sucursal
 * puede cargar la suya (0313).
 */
export const POLITICA_DE_CANCELACION_DE_FABRICA: readonly TramoDeCancelacion[] = [
  { horasAntes: 48, porcentajeQueSeDevuelve: 100 },
  { horasAntes: 0, porcentajeQueSeDevuelve: 0 },
];

/**
 * Cuánto se propone retener de lo que queda de la seña: el tramo de mayor aviso que se cumple; con menos aviso que el menor tramo (o ya pasada la hora), rige el menor (SUPUESTO (DEC-RES-151)). El retenido va al centavo, mitad
 * hacia arriba, y la devolución es el resto (SUPUESTO (DEC-RES-150), el criterio de centavos de A-122). Nunca pasa lo que queda.
 */
export function retencionPropuesta(
  politica: readonly TramoDeCancelacion[],
  horasDeAviso: number,
  libre: Importe,
): Importe {
  const ordenados = [...(politica.length > 0 ? politica : POLITICA_DE_CANCELACION_DE_FABRICA)].sort(
    (a, b) => b.horasAntes - a.horasAntes,
  );
  const tramo = ordenados.find((t) => horasDeAviso >= t.horasAntes) ?? ordenados.at(-1);
  const retiene = porcentajeDesdeTexto(String(100 - (tramo?.porcentajeQueSeDevuelve ?? 0)));
  return redondear(porcentajeDeImporte(libre, retiene), POLITICA_VIGENTE);
}

export const LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION = 2000;
export const MAXIMO_DE_HORAS_DE_UN_TRAMO = 8760;
export const MAXIMO_DE_TRAMOS = 12;

/** Al menos un tramo, horas enteras distintas y porcentaje entero de 0 a 100. */
export function tramosValidos(tramos: readonly TramoDeCancelacion[]): boolean {
  const entero = (n: number, maximo: number) => Number.isInteger(n) && n >= 0 && n <= maximo;
  return (
    tramos.length >= 1 &&
    tramos.length <= MAXIMO_DE_TRAMOS &&
    new Set(tramos.map((t) => t.horasAntes)).size === tramos.length &&
    tramos.every(
      (t) =>
        entero(t.horasAntes, MAXIMO_DE_HORAS_DE_UN_TRAMO) && entero(t.porcentajeQueSeDevuelve, 100),
    )
  );
}
