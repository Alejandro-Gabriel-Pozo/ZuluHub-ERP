import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

export const DECLARACIONES_DE_REVISION = {
  marcarRevisada: {
    accion: "para_revisar.marcar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/para-revisar-marcar.test.ts",
        it: "repetir con la misma clave no suma filas ni auditoría",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
