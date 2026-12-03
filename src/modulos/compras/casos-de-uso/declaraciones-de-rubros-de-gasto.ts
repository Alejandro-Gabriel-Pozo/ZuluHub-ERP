import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_RUBROS = "test/integracion/compras-rubros-de-gasto.test.ts";

/** Los casos de uso de los rubros de gasto (GS-1) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_RUBROS_DE_GASTO = {
  crearRubroDeGasto: {
    accion: "rubros_de_gasto.administrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_RUBROS,
        it: "I1: crear dos veces el mismo rubro (mismo id) deja una sola fila y una sola auditoría y devuelve yaExistia; con el mismo id y otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  desactivarRubroDeGasto: {
    accion: "rubros_de_gasto.administrar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_RUBROS,
        it: "I2: desactivar dos veces el mismo rubro es ok y la segunda no escribe ni audita",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
