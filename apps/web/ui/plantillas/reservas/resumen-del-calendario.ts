import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { diaYMesNumericos, nombreDelDia } from "./fechas-del-calendario";
import type { ResumenDelDia, TarjetaDeCifras } from "./vista-del-calendario";

/** El resumen de un día del Calendario (la ventana de cada día y la de hoy): puro, sin React. Sale de `modelo-del-calendario.ts` para que ese archivo no pase de 400 líneas. */

/** Lo que entrega la composición (`src/composicion/calendario-web.ts`, que la interfaz no importa). */
export type CupoDeLaNocheDelCalendario = Readonly<{
  habitaciones: number;
  bloqueadas: number;
  habilitadas: number;
  ocupadas: number;
  libres: number;
  ocupacionPorcentaje: number;
}>;

export const porcentaje = (n: number): string => `${String(n)} %`;

function tarjeta(
  nombre: string,
  c: CupoDeLaNocheDelCalendario,
  d: DiccionarioResuelto,
): TarjetaDeCifras {
  return {
    nombre,
    porcentaje: porcentaje(c.ocupacionPorcentaje),
    cifras: [
      { rotulo: texto(d, "reservas.habitaciones.titulo"), valor: c.habitaciones },
      { rotulo: texto(d, "reservas.calendario.no_habilitadas"), valor: c.bloqueadas },
      { rotulo: texto(d, "reservas.calendario.reservadas"), valor: c.ocupadas },
      { rotulo: texto(d, "salon.texto.estado_libres"), valor: c.libres },
    ],
  };
}

export function resumenDelDia(
  fecha: string,
  todo: CupoDeLaNocheDelCalendario,
  tipos: readonly Readonly<{ nombre: string; cupo: CupoDeLaNocheDelCalendario }>[],
  d: DiccionarioResuelto,
): ResumenDelDia {
  return {
    titulo: tituloDelResumen(fecha, d),
    todo: tarjeta(texto(d, "reservas.calendario.todo_el_hotel"), todo, d),
    tipos: tipos.map((t) => tarjeta(t.nombre, t.cupo, d)),
  };
}

const tituloDelResumen = (fecha: string, d: DiccionarioResuelto): string =>
  `${texto(d, "reservas.calendario.resumen_del_dia")} · ${nombreDelDia(fecha)} ${diaYMesNumericos(fecha)}`;
