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
  // Anular una seña mal cargada (DEC-RES-125 y 126; dueño 29/12: sin el permiso de cobranza a cuenta): caja de ese cobro abierta y permiso de devolver, más los de anular en Caja y ver la cuenta.
  // No pide el módulo Cuenta corriente: quien puede cobrar una seña sin él también puede corregirla.
  anularCobroDeEstadia: {
    // La puerta de entrada es de Reservas («ver la cuenta»); las de Caja se exigen además.
    accion: "folios.ver",
    tambien: ["movimientos_caja.anular", "devoluciones.registrar"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-anular-cobro-casos.ts",
        it: "la misma clave dos veces, una después de otra y a la vez, anula una sola vez",
      },
    },
  },
  // Retener la seña de una cancelada o dejarla a favor (DEC-RES-130 y 135): quien cancela confirma lo propuesto; apartarse pide el permiso propio, que se exige adentro.
  resolverSenaDeEstadia: {
    accion: "estadias.cancelar",
    tambien: ["folios.ver"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-retener-sena-casos.ts",
        it: "el mismo pedido dos veces, una después de otra y a la vez, deja una sola penalidad",
      },
    },
  },
  anularResolucionDeSena: {
    accion: "estadias.cambiar_destino_de_sena",
    tambien: ["folios.ver"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-retener-sena-casos.ts",
        it: "anular la retención es un registro nuevo, la seña vuelve a quedar pendiente y repetirlo no anula de nuevo",
      },
    },
  },
  // La política de cancelación de la sucursal (0313): configurar, de fábrica gerencia y administración.
  cargarPoliticaDeCancelacion: {
    accion: "estadias.configurar_cancelacion",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-politica-de-cancelacion-casos.ts",
        it: "la misma carga dos veces, una después de otra y a la vez, deja una sola versión",
      },
    },
  },
  // Devolver una seña, total o en partes (dueño 29/12): el permiso de devolver y ver la cuenta; tampoco pide el módulo Cuenta corriente.
  devolverCobroDeEstadia: {
    accion: "folios.ver",
    tambien: ["devoluciones.registrar"],
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-devolver-cobro-casos.ts",
        it: "la misma clave dos veces, una después de otra y a la vez, devuelve una sola vez",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
