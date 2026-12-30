import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_COSTO = "test/integracion/compras-tomar-el-costo.test.ts";

/** El costo de lo recibido en una recepción separada: tomarlo de la factura y corregirlo (parte de `DECLARACIONES`). */
export const DECLARACIONES_DE_COSTO_DE_LO_RECIBIDO = {
  tomarElCosto: {
    accion: "compras.corregir",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_COSTO,
        it: "I1: tomar el costo dos veces (misma clave) deja una sola corrección y un solo ajuste y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  corregirCostoRecibido: {
    accion: "compras.corregir",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_COSTO,
        it: "I1: corregir el costo dos veces (misma clave) deja una sola corrección y un solo ajuste y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  confirmarDatosFiscales: {
    accion: "compras.corregir",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/compras-fecha-anterior-a-los-datos-fiscales.test.ts",
        it: "confirmar: repetir devuelve la misma fila, dos a la vez dejan una y solo gerente o administrador de esa empresa",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
