import { diaDeLaSemana, diasEntre, sumarDias } from "../../../../../src/primitivas/tiempo/dias";
import {
  fechaCivilDesdeTexto,
  type FechaCivil,
} from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";

/**
 * Las fechas del «Calendario» de Reservas (maqueta v8; DEC-RES-041), puras: dónde cae una barra en la grilla, qué día es fin de semana y los nombres abreviados del día y del mes. Una fecha es un día
 * civil del hotel (`aaaa-mm-dd`), nunca un instante: los nombres salen del formateador de fechas de la plataforma (es-AR) sobre ese día fijado a las 12:00 UTC, así no cambian con la zona del servidor ni del
 * navegador. Una fecha que no es civil lanza: nunca se muestra a medias. Las pruebas están en `test/web/modelo-del-calendario.test.ts`.
 */

const formato = (opciones: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat("es-AR", { ...opciones, timeZone: "UTC" });
const DIA_DE_LA_SEMANA = formato({ weekday: "short" });
const DIA_Y_MES = formato({ day: "numeric", month: "short" });
const MES_Y_ANIO = formato({ month: "long", year: "numeric" });

export function civil(fecha: string): FechaCivil {
  const dia = fechaCivilDesdeTexto(fecha);
  if (!dia.ok) throw new RangeError("calendario: no es una fecha civil");
  return dia.valor;
}

const alMediodia = (fecha: string): Date => new Date(`${civil(fecha)}T12:00:00Z`);

/** «lun», «mié». */
export const nombreDelDia = (fecha: string): string =>
  DIA_DE_LA_SEMANA.format(alMediodia(fecha)).replace(".", "");

/** El número del día del mes: 7. */
export const numeroDelDia = (fecha: string): number => Number(civil(fecha).slice(8, 10));

/** «12/12»: el día y el mes con el formateador único de fechas. */
export const diaYMesNumericos = (fecha: string): string =>
  fechaParaMostrar(civil(fecha)).slice(0, 5);

/** Sábado y domingo. */
export const esFinDeSemana = (fecha: string): boolean => diaDeLaSemana(civil(fecha)) >= 6;

/** «7 dic». */
export const diaYMesCortos = (fecha: string): string =>
  DIA_Y_MES.format(alMediodia(fecha)).replace(/\./g, "");

/** «diciembre 2026». */
export function mesYAnio(fecha: string): string {
  const partes = MES_Y_ANIO.formatToParts(alMediodia(fecha));
  const dePartes = (tipo: string): string => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${dePartes("month")} ${dePartes("year")}`;
}

/** El año de la fecha, para el título de la semana. */
export const anioDe = (fecha: string): string => civil(fecha).slice(0, 4);

/** El día anterior (el último que se ve de un rango `[desde, hasta)`). */
export function diaAnterior(fecha: string): string {
  const anterior = sumarDias(civil(fecha), -1);
  if (!anterior.ok) throw new RangeError("calendario: no es una fecha civil");
  return anterior.valor;
}

export type PosicionDeLaBarra = Readonly<{
  /** Días desde el comienzo de la vista hasta donde empieza (la barra empieza a la tarde de la entrada). */
  inicio: number;
  largo: number;
  cortadaALaIzquierda: boolean;
  cortadaALaDerecha: boolean;
}>;

/**
 * Dónde cae una barra de `entrada` a `salida` en una vista que empieza en `comienzo` y dura `noches`: empieza a la tarde del día de entrada (medio día adentro) y termina a la mañana del día de
 * salida; lo que se sale de la vista se recorta y se marca. `null` si no cae adentro (termina antes de empezar la vista o empieza después de terminar). Previene: una estadía dibujada en una
 * noche que no ocupa.
 */
export function posicionDeLaBarra(
  comienzo: string,
  entrada: string,
  salida: string,
  noches: number,
): PosicionDeLaBarra | null {
  const inicio = diasEntre(civil(comienzo), civil(entrada)) + 0.5;
  const fin = diasEntre(civil(comienzo), civil(salida)) + 0.5;
  if (fin <= 0 || inicio >= noches) return null;
  return {
    inicio: Math.max(inicio, 0),
    largo: Math.min(fin, noches) - Math.max(inicio, 0),
    cortadaALaIzquierda: inicio < 0,
    cortadaALaDerecha: fin > noches,
  };
}

/** Una barra tan corta que solo cabe el ícono (menos de día y quinto). */
export const esMini = (largo: number): boolean => largo < 1.2;
