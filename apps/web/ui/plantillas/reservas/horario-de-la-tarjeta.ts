import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "./fechas-del-calendario";
import type { BotonDeLaHabitacion } from "./vista-de-la-reserva";

/** Lo que manda el servidor (`avisoDeHorario`). */
export type HorarioDeLaEstadia = Readonly<{
  tipo: "ENTRADA_ANTICIPADA" | "ENTRO_ANTES" | "SALIDA_TARDE";
  hora: string;
  dia: string | null;
}>;

/**
 * El único lugar donde se arma el aviso de horario: la entrada anticipada va en la ventana de «Registrar entrada» y la salida tarde en la de «Registrar salida». Quien llega antes de su FECHA lee primero,
 * en la ventana de la entrada, que todavía no es el día (la misma frase del rechazo, que entonces no se repite) y, si no puede reprogramar, a quién pedírselo (DEC-PAN-138). No cambia ningún botón.
 */
export function conElHorario(
  botones: readonly BotonDeLaHabitacion[],
  horario: HorarioDeLaEstadia | null | undefined,
  /** Solo si la fecha de entrada todavía no llegó; `motivo`: a quién pedir «Reprogramar», o `null` si puede. */
  antesDeFecha: Readonly<{ motivo: string | null }> | null,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  const avisos: Partial<Record<BotonDeLaHabitacion["accion"], string>> = {};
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
  const dia =
    antesDeFecha === null
      ? null
      : {
          frase: texto(d, "reservas.error.entrada_antes_de_fecha"),
          resto: antesDeFecha.motivo ?? "",
          rechazo: "RESERVAS_ENTRADA_ANTES_DE_FECHA",
        };
  return botones.map((original) => {
    const b =
      dia !== null && original.accion === "entrada"
        ? { ...original, avisosEnCurso: [dia, ...(original.avisosEnCurso ?? [])] }
        : original;
    const aviso = avisos[b.accion];
    return aviso === undefined ? b : { ...b, avisos: [...(b.avisos ?? []), aviso] };
  });
}
