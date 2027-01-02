import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const DE_LAS_CONSULTAS = "test/integracion/consultas-de-alojamiento.test.ts";

/** Lo que declaran los casos de uso de las consultas de alojamiento; `declaraciones.ts` lo junta. */
export const DECLARACIONES_DE_CONSULTAS_DE_ALOJAMIENTO = {
  cargarConsulta: {
    accion: "consultas.atender",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_CONSULTAS,
        it: "cargar dos veces con el mismo id (a la vez o después) deja una sola consulta y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  seguirConsulta: {
    accion: "consultas.atender",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_CONSULTAS,
        it: "pasar a seguimiento dos veces (a la vez o después): una cambia y la otra ve que ya estaba, sin auditar de nuevo",
      },
    },
  },
  descartarConsulta: {
    accion: "consultas.atender",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_CONSULTAS,
        it: "descartar dos veces (a la vez o después): una descarta y la otra ve que ya estaba, sin auditar de nuevo",
      },
    },
  },
  crearClienteDeConsulta: {
    accion: "consultas.atender",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_CONSULTAS,
        it: "crear el cliente dos veces (a la vez o después) deja una sola ficha y la segunda ve que ya estaba",
      },
    },
  },
  retenerHabitacion: {
    accion: "consultas.atender",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_CONSULTAS,
        it: "retener dos veces con el mismo id (a la vez o después) deja una sola retención",
      },
    },
  },
  liberarRetencion: {
    accion: "consultas.atender",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_CONSULTAS,
        it: "liberar dos veces (a la vez o después): una libera y la otra ve que ya estaba",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
