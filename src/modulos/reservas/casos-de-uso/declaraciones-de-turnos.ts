import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const DE_LOS_TURNOS = "test/integracion/turnos.test.ts";

/** Lo que declaran «dar» y «cancelar turno»; `declaraciones.ts` lo junta. */
export const DECLARACIONES_DE_TURNOS = {
  crearTurno: {
    accion: "turnos.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_TURNOS,
        it: "dar un turno dos veces con el mismo id (a la vez o después) deja uno solo, una ocupación y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  cancelarTurno: {
    accion: "turnos.cancelar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_TURNOS,
        it: "cancelar dos veces (a la vez o después): una cancela y la otra ve que ya estaba, sin escribir ni auditar de nuevo",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
