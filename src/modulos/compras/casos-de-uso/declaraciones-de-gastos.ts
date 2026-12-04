import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_GASTOS = "test/integracion/compras-gastos.test.ts";

/** Los casos de uso de los gastos (GS-2) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_GASTOS = {
  registrarGasto: {
    accion: "gastos.registrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_GASTOS,
        it: "I1: el mismo gasto dos veces (misma clave) deja un solo comprobante, un solo cargo y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA; el mismo comprobante con otra clave, COMPROBANTE_YA_REGISTRADO",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
