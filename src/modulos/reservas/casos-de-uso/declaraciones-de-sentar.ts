import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const PRUEBA = "test/integracion/reservas-de-mesa-sentar.test.ts";

/** Lo que declaran «sentar» y su deshacer (orquestan el salón, por eso se arman en la composición). */
export const DECLARACIONES_DE_SENTAR = {
  sentarReservaDeMesa: {
    accion: "salon.reservar_mesa",
    tambien: ["cuentas.abrir"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "sentar dos veces (a la vez o después) abre una sola cuenta y deja una constancia",
      },
    },
  },
  deshacerSentarReservaDeMesa: {
    accion: "salon.cancelar_reserva_de_mesa",
    tambien: ["cuentas.anular"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "deshacer sin pedidos libera la mesa y vuelve a confirmada; repetirlo no escribe",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
