import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const DE_LOS_PRESUPUESTOS = "test/integracion/presupuestos-casos.test.ts";
const DE_LA_PLANTILLA = "test/integracion/presupuestos-plantilla.test.ts";
const DE_LA_FIRMA = "test/integracion/presupuestos-firma.test.ts";
const DE_LAS_REFERENCIAS = "test/integracion/presupuestos-referencias.test.ts";

/** Los casos de uso de Presupuestos (P2), la acción que cada uno exige al guard (cruce X1 de ADR-003), cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija. `tambien`: cargar contenido es escribir precios a mano (DEC-VEN-124). */
export const DECLARACIONES = {
  crearPresupuesto: {
    accion: "presupuestos.preparar",
    tambien: ["presupuestos.ajustar_precio"],
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_PRESUPUESTOS,
        it: "cargar dos veces el mismo presupuesto deja uno solo, una auditoría y un número; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  reemplazarPresupuesto: {
    accion: "presupuestos.preparar",
    tambien: ["presupuestos.ajustar_precio", "presupuestos.anular"],
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_PRESUPUESTOS,
        it: "reemplazar dos veces con el mismo id anula uno y carga uno; la segunda devuelve yaExistia",
      },
    },
  },
  editarPresupuesto: {
    accion: "presupuestos.preparar",
    tambien: ["presupuestos.ajustar_precio"],
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_PRESUPUESTOS,
        it: "editar con lo que ya dice devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  anularPresupuesto: {
    accion: "presupuestos.anular",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_PRESUPUESTOS,
        it: "anular dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  registrarRespuesta: {
    accion: "presupuestos.registrar_respuesta",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_PRESUPUESTOS,
        it: "registrar dos veces la misma respuesta devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  cargarImagenDePlantilla: {
    accion: "presupuestos.configurar_documento",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LA_PLANTILLA,
        it: "cargar dos veces la misma imagen, también a la vez, deja una fila, un objeto citado y una auditoría",
      },
    },
  },
  guardarPlantillaDePresupuesto: {
    accion: "presupuestos.configurar_documento",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LA_PLANTILLA,
        it: "guardar dos veces lo mismo, también a la vez, deja una sola versión y una sola auditoría",
      },
    },
  },
  registrarReferenciaDePresupuesto: {
    accion: "presupuestos.registrar_respuesta",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_REFERENCIAS,
        it: "cargar dos veces el mismo archivo, también a la vez, deja una fila, un objeto y una auditoría",
      },
    },
  },
  firmarPresupuesto: {
    accion: "presupuestos.emitir",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LA_FIRMA,
        it: "firmar dos veces, también a la vez, deja una sola emisión, un solo envío y una sola auditoría",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
