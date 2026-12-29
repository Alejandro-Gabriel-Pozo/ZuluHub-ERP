import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/** El cobro de la seña de una estadía: su acción «Registrar cobros de reservas» (DEC-RES-129) y además el permiso de Caja, que exige la pieza de la seña. */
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
  // Anular una seña mal cargada (DEC-RES-125 y 126): pide TODOS los permisos de la operación, ninguno nuevo. La acción de entrada es la de anular una cobranza a cuenta.
  anularCobroDeEstadia: {
    accion: "cuenta_corriente.anular_cobranza_a_cuenta",
    tambien: ["folios.ver", "movimientos_caja.anular", "devoluciones.registrar"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-anular-cobro-casos.ts",
        it: "la misma clave dos veces, una después de otra y a la vez, anula una sola vez",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
