import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_REINTEGROS = "test/integracion/compras-reintegro.test.ts";

/** Los casos de uso del reintegro de un proveedor (CP-4a) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_REINTEGROS = {
  registrarReintegroDeProveedor: {
    accion: "comprobantes_de_proveedor.pagar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_REINTEGROS,
        it: "I1: el mismo reintegro dos veces (misma clave) deja un reintegro, un asiento, sus imputaciones y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  anularReintegro: {
    accion: "comprobantes_de_proveedor.anular_pago",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_REINTEGROS,
        it: "I2: anular dos veces el mismo reintegro (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, REINTEGRO_YA_ANULADO; con la misma clave y otro motivo, CLAVE_REUTILIZADA",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
