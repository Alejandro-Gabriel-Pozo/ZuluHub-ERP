import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO = "test/integracion/motivos-casos.test.ts";
export const DECLARACIONES_DE_MOTIVOS = {
  crearMotivo: {
    accion: "motivos.administrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO,
        it: "crear dos veces el mismo motivo deja una fila y una auditoría; el mismo id con otro texto es CLAVE_REUTILIZADA",
      },
    },
  },
  corregirMotivo: {
    accion: "motivos.administrar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "corregir dos veces con el mismo texto escribe una sola vez",
      },
    },
  },
  activarMotivo: {
    accion: "motivos.administrar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: { archivo: ARCHIVO, it: "desactivar dos veces escribe una sola vez" },
    },
  },
  ordenarMotivos: {
    accion: "motivos.administrar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: { archivo: ARCHIVO, it: "repetir el mismo orden no escribe ni audita" },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
