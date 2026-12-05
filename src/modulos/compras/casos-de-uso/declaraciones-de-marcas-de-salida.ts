import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_MARCAS = "test/integracion/compras-salida-con-gasto.test.ts";

/** Los casos de uso de la marca «Esa salida ya tiene factura» (GS-MARCA) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_MARCAS_DE_SALIDA = {
  marcarSalidaConGasto: {
    accion: "gastos.registrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_MARCAS,
        it: "I1: marcar dos veces la misma salida (misma clave) deja una sola marca y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA; marcar de nuevo tras anular la marca entra como marca nueva",
      },
    },
  },
  anularMarcaDeSalida: {
    accion: "gastos.anular",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_MARCAS,
        it: "I2: anular la marca dos veces (misma clave) deja una sola anulación y una sola auditoría y devuelve yaExistia; con otra clave, MARCA_YA_ANULADA; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
