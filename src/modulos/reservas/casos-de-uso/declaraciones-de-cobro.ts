import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/** El cobro de la seña de una estadía: su acción (dueño, 28/12: «Registrar cobros de reservas») y además el permiso de Caja, que exige la pieza de la seña. */
export const DECLARACIONES_DE_COBRO = {
  registrarCobroDeEstadia: {
    accion: "reservas.registrar_cobro",
    tambien: ["ingresos_de_dinero.registrar"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-cobro-casos.ts",
        it: "la misma clave dos veces, una después de otra y a la vez, deja un solo cobro; con otro pedido, CLAVE_REUTILIZADA",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
