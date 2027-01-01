import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "./fechas-del-calendario";
import type { BotonDeLaHabitacion } from "./vista-de-la-reserva";

/** Lo que manda el servidor (`avisoDeHorario`). */
export type HorarioDeLaEstadia = Readonly<{
  tipo: "ENTRADA_ANTICIPADA" | "SALIDA_TARDE";
  hora: string;
  dia: string | null;
}>;

/**
 * El único lugar donde se arma el aviso de horario: la entrada anticipada va en la ventana de «Registrar entrada» y la salida tarde en la de «Registrar salida». Quien llega antes de su fecha y no puede
 * reprogramar lee además a quién pedírselo (`motivoDeReprogramar`, DEC-PAN-138). Avisa: no cambia ningún botón.
 */
export function conElHorario(
  botones: readonly BotonDeLaHabitacion[],
  horario: HorarioDeLaEstadia | null | undefined,
  motivoDeReprogramar: string | null,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  const avisos: Partial<Record<BotonDeLaHabitacion["accion"], string>> = {};
  if (motivoDeReprogramar !== null) avisos.entrada = motivoDeReprogramar;
  if (horario?.tipo === "ENTRADA_ANTICIPADA") {
    avisos.entrada = texto(d, "reservas.horario.entrada_anticipada", { hora: horario.hora });
  }
  if (horario?.tipo === "SALIDA_TARDE") {
    const { hora, dia } = horario;
    avisos.salida =
      dia === null
        ? texto(d, "reservas.horario.salida_tarde", { hora })
        : texto(d, "reservas.horario.salida_tarde_de_otro_dia", {
            hora,
            fecha: fechaParaMostrar(civil(dia)),
          });
  }
  return botones.map((b) => {
    const aviso = avisos[b.accion];
    return aviso === undefined ? b : { ...b, avisos: [...(b.avisos ?? []), aviso] };
  });
}
