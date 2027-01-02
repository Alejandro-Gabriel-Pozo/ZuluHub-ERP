import { minutosDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDelModulo, horaDelModulo } from "./habitaciones";

/** Las reglas puras de la reserva de una mesa (0430, 0431). Sin reloj, sin azar y sin I/O: el «ahora» entra como dato. La base repite los rangos. */

/** SUPUESTO (DEC-RES-230): lo que dura una mesa reservada si la sucursal no cargó otra cosa. El mismo valor que el DEFAULT de `configuracion_de_reserva_de_mesa.duracion_minutos` (0431): una prueba los compara. */
export const DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS = 90;
export const DURACION_MINIMA_DE_UNA_MESA_EN_MINUTOS = 15;
export const DURACION_MAXIMA_DE_UNA_MESA_EN_MINUTOS = 600;
export const TOPE_MAXIMO_DE_COMENSALES_RESERVADOS = 999;

export type AvisoDeReservaDeMesa = "SUPERA_LAS_SILLAS" | "SUPERA_EL_TOPE";

const entre = (n: number, minimo: number, maximo: number) =>
  Number.isSafeInteger(n) && n >= minimo && n <= maximo;

export function configuracionDeMesaValida(
  duracionMinutos: number,
  topeDeComensales: number | null,
): Resultado<null, "DURACION_INVALIDA" | "TOPE_INVALIDO"> {
  if (
    !entre(
      duracionMinutos,
      DURACION_MINIMA_DE_UNA_MESA_EN_MINUTOS,
      DURACION_MAXIMA_DE_UNA_MESA_EN_MINUTOS,
    )
  ) {
    return err("DURACION_INVALIDA");
  }
  if (
    topeDeComensales !== null &&
    !entre(topeDeComensales, 1, TOPE_MAXIMO_DE_COMENSALES_RESERVADOS)
  ) {
    return err("TOPE_INVALIDO");
  }
  return ok(null);
}

/**
 * El inicio en instantes. `fecha` es el día de la JORNADA de la sucursal (la noche que se está reservando): una hora anterior al corte es la madrugada del día siguiente, así «sábado 00:30» con corte a las 6 es
 * la noche del sábado y no la del viernes. Sin `horaDeCorte` (o corte 00:00) la jornada es el día de almanaque.
 */
export function inicioDeLaReserva(
  fecha: unknown,
  hora: unknown,
  horaDeCorte: string = "00:00",
): Resultado<Date, "FECHA_INVALIDA" | "HORA_INVALIDA"> {
  const dia = fechaDelModulo(fecha);
  if (!dia.ok) return dia;
  const horaLeida = horaDelModulo(hora);
  if (!horaLeida.ok) return horaLeida;
  const corte = horaDelModulo(horaDeCorte.slice(0, 5));
  if (!corte.ok) return corte;
  const minutos = minutosDelDia(horaLeida.valor);
  const deMadrugada = minutos < minutosDelDia(corte.valor) ? 24 * 60 : 0;
  return ok(
    new Date(inicioDelDiaEnArgentina(dia.valor).getTime() + (minutos + deMadrugada) * 60_000),
  );
}

/** `[inicio, fin)`. No se carga una que ya terminó. */
export function tramoDeLaReserva(
  inicio: Date,
  duracionMinutos: number,
  ahora: Date,
): Resultado<Readonly<{ inicio: Date; fin: Date }>, "FECHA_EN_EL_PASADO"> {
  const fin = new Date(inicio.getTime() + duracionMinutos * 60_000);
  return fin.getTime() <= ahora.getTime() ? err("FECHA_EN_EL_PASADO") : ok({ inicio, fin });
}
