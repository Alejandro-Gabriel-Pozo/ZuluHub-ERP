import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/** La limpieza de habitaciones (0470). Se suma a `DECLARACIONES` del módulo. */
export const CASOS_DE_LIMPIEZA = {
  marcarLimpieza: {
    accion: "habitaciones.marcar_limpieza",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/reservas-limpieza.test.ts",
        it: "marcar dos veces con la misma clave deja un solo evento y una auditoría; con otro pedido, CLAVE_REUTILIZADA",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
