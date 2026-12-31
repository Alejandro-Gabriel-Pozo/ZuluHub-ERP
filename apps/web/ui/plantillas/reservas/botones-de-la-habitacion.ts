import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import type { BotonDeLaHabitacion } from "./vista-de-la-reserva";

/**
 * Qué botones de recepción ofrece cada habitación según su estado y el permiso de ESA acción (una ayuda: el servidor vuelve a decidir). Entrada, salida y «no vino» llevan su pregunta; lo
 * último que se hizo (entrada, salida, «no vino» o cancelación) se puede deshacer con el permiso de haberlo hecho o con `estadias.deshacer` (acta A-112 punto 5).
 */
export function botonesDe(
  e: Readonly<{
    estado: "CONFIRMADA" | "EN_CASA" | "FINALIZADA" | "CANCELADA" | "NO_SHOW";
    entrada: string;
    hoy: string;
    titular: string;
  }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  const pregunta = (
    clave:
      | "reservas.reserva.preguntar_entrada"
      | "reservas.reserva.preguntar_salida"
      | "reservas.reserva.preguntar_no_show",
  ) => texto(d, clave, { titular: e.titular });
  const deshacer = (propio: boolean | undefined): BotonDeLaHabitacion[] =>
    puede(propio) || puede(ofertas.deshacerEstadia)
      ? [{ accion: "deshacer", texto: texto(d, "reservas.reserva.deshacer") }]
      : [];
  switch (e.estado) {
    case "CONFIRMADA":
      return [
        ...(puede(ofertas.registrarEntrada)
          ? [
              {
                accion: "entrada",
                texto: texto(d, "reservas.reserva.registrar_entrada"),
                pregunta: pregunta("reservas.reserva.preguntar_entrada"),
              } as const,
            ]
          : []),
        ...(puede(ofertas.noSePresento) && e.entrada <= e.hoy // Antes, el servidor lo rechaza.
          ? [
              {
                accion: "no_show",
                texto: texto(d, "reservas.reserva.no_se_presento"),
                pregunta: pregunta("reservas.reserva.preguntar_no_show"),
              } as const,
            ]
          : []),
        ...(puede(ofertas.cancelarEstadia)
          ? [{ accion: "cancelar", texto: texto(d, "catalogo.accion.cancelar") } as const]
          : []),
      ];
    case "EN_CASA":
      return [
        ...(puede(ofertas.registrarSalida)
          ? [
              {
                accion: "salida",
                texto: texto(d, "reservas.reserva.registrar_salida"),
                pregunta: pregunta("reservas.reserva.preguntar_salida"),
              } as const,
            ]
          : []),
        ...deshacer(ofertas.registrarEntrada),
      ];
    case "FINALIZADA":
      return deshacer(ofertas.registrarSalida);
    case "NO_SHOW":
      return deshacer(ofertas.noSePresento);
    case "CANCELADA":
      return deshacer(ofertas.cancelarEstadia);
  }
}
