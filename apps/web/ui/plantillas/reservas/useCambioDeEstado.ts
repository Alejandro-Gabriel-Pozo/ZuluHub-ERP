import { useActionState, useTransition } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";

const SIN_ERROR = { error: null } as const;

/**
 * Lo que necesita un interruptor «Activo» / «Activa» de una fila de Reservas: mandar la acción (ya ligada por la página con el estado que se quiere y la versión que se vio, así que repetirla es
 * inocua) en cuanto se lo toca, no volver a mandarla mientras corre y guardar el error que devuelva el servidor para mostrarlo en la fila. El estado marcado lo manda siempre la página (la lista que
 * el servidor vuelve a pedir): si el servidor rechaza, el interruptor sigue como estaba.
 */
export function useCambioDeEstado(accion: AccionDeFormulario): Readonly<{
  error: ErrorPublico | null;
  enCurso: boolean;
  cambiar: () => void;
}> {
  const [resultado, enviar] = useActionState(accion, SIN_ERROR);
  const [enCurso, empezar] = useTransition();
  return {
    error: resultado.error,
    enCurso,
    cambiar: () => {
      empezar(() => {
        enviar(new FormData());
      });
    },
  };
}
