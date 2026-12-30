import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { importeCero, restar, type Importe } from "../../../primitivas/dinero/importe";
import { porcentajeDeImporte } from "../../../primitivas/dinero/monto-exacto";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

export const DESTINOS_DE_LO_NO_DEVUELTO = ["RETENCION", "A_FAVOR"] as const;
export type DestinoDeLoNoDevuelto = (typeof DESTINOS_DE_LO_NO_DEVUELTO)[number];

/** Un tramo de la política de cancelación: con al menos `horasAntes` de aviso se devuelve ese porcentaje de la seña, y lo que no se devuelve se retiene o queda a favor del cliente. */
export type TramoDeCancelacion = Readonly<{
  horasAntes: number;
  porcentajeQueSeDevuelve: number;
  destinoDeLoNoDevuelto: DestinoDeLoNoDevuelto;
}>;

/**
 * La de fábrica (DEC-RES-130): con menos de 48 horas hasta la hora de entrada se retiene la seña entera. SUPUESTO (DEC-RES-150): «la seña entera» a confirmar por el dueño. Cada sucursal
 * puede cargar la suya (0313).
 */
export const POLITICA_DE_CANCELACION_DE_FABRICA: readonly TramoDeCancelacion[] = [
  { horasAntes: 48, porcentajeQueSeDevuelve: 100, destinoDeLoNoDevuelto: "RETENCION" },
  { horasAntes: 0, porcentajeQueSeDevuelve: 0, destinoDeLoNoDevuelto: "RETENCION" },
];

/**
 * Qué se propone con lo que la política no devuelve de una seña: cuánto y con qué destino. Rige el tramo de mayor aviso que se cumple; con menos aviso que el menor tramo (o ya pasada la hora), el menor
 * (SUPUESTO (DEC-RES-151)). El porcentaje es sobre lo depositado (`total`), al centavo y mitad hacia arriba (SUPUESTO (DEC-RES-150), el criterio de A-122); se descuenta lo ya retenido o dejado a favor y
 * nunca pasa lo que queda sin usar (`libre`): devolver una parte antes no achica lo que corresponde retener.
 */
export function propuestaDeCancelacion(
  politica: readonly TramoDeCancelacion[],
  horasDeAviso: number,
  sena: Readonly<{ total: Importe; yaResuelto: Importe; libre: Importe }>,
): Readonly<{ importe: Importe; destino: DestinoDeLoNoDevuelto }> {
  const ordenados = [...(politica.length > 0 ? politica : POLITICA_DE_CANCELACION_DE_FABRICA)].sort(
    (a, b) => b.horasAntes - a.horasAntes,
  );
  const tramo = ordenados.find((t) => horasDeAviso >= t.horasAntes) ?? ordenados.at(-1);
  if (tramo === undefined) throw new Error("invariante rota: una política sin tramos");
  const parte = porcentajeDesdeTexto(String(100 - tramo.porcentajeQueSeDevuelve));
  const noSeDevuelve = redondear(porcentajeDeImporte(sena.total, parte), POLITICA_VIGENTE);
  const falta = restar(noSeDevuelve, sena.yaResuelto);
  const importe =
    falta.unidades <= 0n
      ? importeCero(sena.libre.moneda)
      : falta.unidades > sena.libre.unidades
        ? sena.libre
        : falta;
  return { importe, destino: tramo.destinoDeLoNoDevuelto };
}

export const LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION = 2000;
export const MAXIMO_DE_HORAS_DE_UN_TRAMO = 8760;
export const MAXIMO_DE_TRAMOS = 12;

/** Al menos un tramo, horas enteras distintas, porcentaje entero de 0 a 100 y un destino conocido. */
export function tramosValidos(tramos: readonly TramoDeCancelacion[]): boolean {
  const entero = (n: number, maximo: number) => Number.isInteger(n) && n >= 0 && n <= maximo;
  return (
    tramos.length >= 1 &&
    tramos.length <= MAXIMO_DE_TRAMOS &&
    new Set(tramos.map((t) => t.horasAntes)).size === tramos.length &&
    tramos.every(
      (t) =>
        entero(t.horasAntes, MAXIMO_DE_HORAS_DE_UN_TRAMO) &&
        entero(t.porcentajeQueSeDevuelve, 100) &&
        DESTINOS_DE_LO_NO_DEVUELTO.includes(t.destinoDeLoNoDevuelto),
    )
  );
}
