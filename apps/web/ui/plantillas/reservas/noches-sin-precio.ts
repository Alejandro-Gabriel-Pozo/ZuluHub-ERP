import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { PrecioLeido } from "./modelo-del-precio";
import type { BotonDeLaHabitacion } from "./vista-de-la-reserva";

/** «1 noche» o «{n} noches», con los textos ya aprobados del Calendario. */
export const cuantasNoches = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.calendario.noche")
    : texto(d, "reservas.calendario.noches", { n: String(n) });

/** El aviso de DEC-RES-122, el mismo en la cuenta y junto a «Registrar salida»; `null` si todas las noches tienen precio. */
export const avisoDeNochesSinPrecio = (cuantas: number, d: DiccionarioResuelto): string | null =>
  cuantas === 0
    ? null
    : texto(d, "reservas.cuenta.saldo_sin_noches", { noches: cuantasNoches(cuantas, d) });

/**
 * Avisa, sin trabar, antes de registrar la salida (dueño, 28/12: «A, y que avise al registrar la salida»): una noche que nunca tuvo precio no se cobra después. Cuenta solo las sin precio que QUEDAN en la
 * estadía si se registra hoy (`salidaSiSaleHoy`, la regla del servidor): las que se pierden por irse antes no son para cargar. Sin el botón, sin el precio o sin esa fecha, no dice nada.
 */
export const avisoAlRegistrarLaSalida = (
  habitacion: Readonly<{ precio: PrecioLeido | null; salidaSiSaleHoy?: string | null | undefined }>,
  botones: readonly BotonDeLaHabitacion[],
  d: DiccionarioResuelto,
): string | null => {
  const { precio, salidaSiSaleHoy: hasta } = habitacion;
  if (precio === null || hasta == null || !botones.some((b) => b.accion === "salida")) return null;
  const quedan = precio.noches.filter((n) => n.total === null && n.noche < hasta);
  return avisoDeNochesSinPrecio(quedan.length, d);
};
