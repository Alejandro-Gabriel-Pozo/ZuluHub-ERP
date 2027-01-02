import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const PRUEBA = "test/integracion/agencias-casos.test.ts";

/** Los casos de uso de Agencias, la acción que cada uno exige al guard (cruce X1 de ADR-003), cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija. */
export const DECLARACIONES = {
  darDeAltaAgencia: {
    accion: "agencias.gestionar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: PRUEBA,
        it: "cargar dos veces la misma agencia deja una sola y una auditoría; el mismo id con otros datos es CLAVE_REUTILIZADA",
      },
    },
  },
  cambiarAgencia: {
    accion: "agencias.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: { archivo: PRUEBA, it: "cambiar dos veces lo mismo no escribe ni audita de nuevo" },
    },
  },
  ponerAgencia: {
    accion: "agencias.asignar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: { archivo: PRUEBA, it: "poner dos veces la misma agencia no duplica ni audita" },
    },
  },
  quitarAgencia: {
    accion: "agencias.asignar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: { archivo: PRUEBA, it: "quitar dos veces: la segunda no escribe ni audita" },
    },
  },
  liquidar: {
    accion: "agencias.liquidar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: PRUEBA,
        it: "liquidar dos veces con el mismo id registra una sola liquidación",
      },
    },
  },
  anularLiquidacion: {
    accion: "agencias.anular_liquidacion",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: { archivo: PRUEBA, it: "anular dos veces: la segunda no escribe ni audita" },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
