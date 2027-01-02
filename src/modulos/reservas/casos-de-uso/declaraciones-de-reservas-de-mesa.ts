import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const PRUEBA = "test/integracion/reservas-de-mesa.test.ts";

/** Lo que declaran los casos de uso de la reserva de mesa; `declaraciones.ts` lo junta. */
export const DECLARACIONES_DE_RESERVAS_DE_MESA = {
  crearReservaDeMesa: {
    accion: "salon.reservar_mesa",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: PRUEBA,
        it: "el mismo alta dos veces (a la vez o después) deja una reserva, un historial y una ocupación; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarReservaDeMesa: {
    accion: "salon.reservar_mesa",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: PRUEBA,
        it: "editar cambia mesa y horario con antes y después en la auditoría; repetirlo no escribe y una versión vieja no pisa",
      },
    },
  },
  cancelarReservaDeMesa: {
    accion: "salon.cancelar_reserva_de_mesa",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "cancelar libera la mesa; repetirlo, a la vez o después, no escribe de nuevo",
      },
    },
  },
  marcarNoVinoReservaDeMesa: {
    accion: "salon.cancelar_reserva_de_mesa",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "«no vino» libera la mesa y repetirlo no escribe de nuevo",
      },
    },
  },
  deshacerReservaDeMesa: {
    accion: "salon.cancelar_reserva_de_mesa",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "deshacer dos veces a la vez recupera una sola vez; contra una reserva nueva de la misma mesa gana una sola",
      },
    },
  },
  configurarReservasDeMesa: {
    accion: "salon.configurar_reservas_de_mesa",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: PRUEBA,
        it: "configurar deja auditoría con antes y después; repetirlo no escribe y dos a la vez no se pisan",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
