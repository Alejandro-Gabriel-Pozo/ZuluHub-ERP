import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { BotonDeLaHabitacion } from "./vista-de-la-reserva";

/** Lo que manda el servidor (`avisoDeHorario`). */
export type HorarioDeLaEstadia = Readonly<{
  tipo: "ENTRADA_ANTICIPADA" | "SALIDA_TARDE";
  hora: string;
}>;

/**
 * Dónde se lee el aviso de horario, una sola vez: el de quien todavía no entró, en la ventana de «Registrar entrada»; la salida tarde, en la de «Registrar salida»; y el de quien ya entró antes de hora,
 * en la tarjeta. Avisa: no cambia ningún botón.
 */
export function conElHorario(
  botones: readonly BotonDeLaHabitacion[],
  estado: string,
  horario: HorarioDeLaEstadia | null | undefined,
  d: DiccionarioResuelto,
): Readonly<{ botones: BotonDeLaHabitacion[]; linea: string | null }> {
  if (horario == null) return { botones: [...botones], linea: null };
  const anticipada = horario.tipo === "ENTRADA_ANTICIPADA";
  const aviso = texto(
    d,
    anticipada ? "reservas.horario.entrada_anticipada" : "reservas.horario.salida_tarde",
    { hora: horario.hora },
  );
  if (anticipada && estado !== "CONFIRMADA") return { botones: [...botones], linea: aviso };
  const accion = anticipada ? "entrada" : "salida";
  return {
    botones: botones.map((b) =>
      b.accion === accion ? { ...b, avisos: [...(b.avisos ?? []), aviso] } : b,
    ),
    linea: null,
  };
}
