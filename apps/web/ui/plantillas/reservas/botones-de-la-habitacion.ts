import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaDeReservas, puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import { rutaDeLaCuenta } from "./rutas-de-reservas";
import type { BotonDeLaHabitacion } from "./vista-de-la-reserva";

/** «La habitación está bloqueada del 31/12/2026 al 02/01/2027: Pintura.» El motivo es texto del hotel: su punto final no se repite y sin él no van los dos puntos. */
function avisoDeBloqueo(
  b: Readonly<{ desde: string; hasta: string; motivo: string }>,
  d: DiccionarioResuelto,
): string {
  const fechas = { desde: fechaDeReservas(b.desde), hasta: fechaDeReservas(b.hasta) };
  const motivo = b.motivo.trim().replace(/\.+$/, "");
  return motivo === ""
    ? texto(d, "reservas.reserva.aviso_de_bloqueo_sin_motivo", fechas)
    : texto(d, "reservas.reserva.aviso_de_bloqueo", { ...fechas, motivo });
}

/**
 * Qué botones de recepción ofrece cada habitación según su estado y el permiso de ESA acción (una ayuda: el servidor vuelve a decidir). Entrada, salida y «no vino» llevan su pregunta; lo
 * último que se hizo (entrada, salida, «no vino» o cancelación) se puede deshacer con el permiso de haberlo hecho o con `estadias.deshacer` (acta A-112 punto 5).
 */
export function botonesDe(
  e: Readonly<{
    id: string;
    estado: "CONFIRMADA" | "EN_CASA" | "FINALIZADA" | "CANCELADA" | "NO_SHOW";
    entrada: string;
    hoy: string;
    titular: string;
    bloqueosAlEntrar?: readonly Readonly<{ desde: string; hasta: string; motivo: string }>[];
  }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
  reservaId: string,
): BotonDeLaHabitacion[] {
  const pregunta = (
    clave:
      | "reservas.reserva.preguntar_entrada"
      | "reservas.reserva.preguntar_salida"
      | "reservas.reserva.preguntar_no_show"
      | "reservas.reserva.preguntar_deshacer_entrada"
      | "reservas.reserva.preguntar_deshacer_salida"
      | "reservas.reserva.preguntar_deshacer_no_show"
      | "reservas.reserva.preguntar_deshacer_cancelacion",
  ) => texto(d, clave, { titular: e.titular });
  const deshacer = (
    propio: boolean | undefined,
    que: Parameters<typeof pregunta>[0],
  ): BotonDeLaHabitacion[] =>
    puede(propio) || puede(ofertas.deshacerEstadia)
      ? [
          {
            accion: "deshacer",
            texto: texto(d, "reservas.reserva.deshacer"),
            pregunta: pregunta(que),
            ...(puede(ofertas.verCuenta)
              ? {
                  cuenta: {
                    texto: texto(d, "ventas.venta.ver_cuenta"),
                    href: rutaDeLaCuenta(e.id, reservaId),
                  },
                }
              : {}),
          },
        ]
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
                avisos: e.bloqueosAlEntrar?.map((b) => avisoDeBloqueo(b, d)),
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
        ...deshacer(ofertas.registrarEntrada, "reservas.reserva.preguntar_deshacer_entrada"),
      ];
    case "FINALIZADA":
      return deshacer(ofertas.registrarSalida, "reservas.reserva.preguntar_deshacer_salida");
    case "NO_SHOW":
      return deshacer(ofertas.noSePresento, "reservas.reserva.preguntar_deshacer_no_show");
    case "CANCELADA":
      return deshacer(ofertas.cancelarEstadia, "reservas.reserva.preguntar_deshacer_cancelacion");
  }
}
