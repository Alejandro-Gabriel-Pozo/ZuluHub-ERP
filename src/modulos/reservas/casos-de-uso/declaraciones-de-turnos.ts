import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const DE_LOS_TURNOS = "test/integracion/turnos.test.ts";
const DE_LOS_SERVICIOS = "test/integracion/turnos-servicios.test.ts";

const DE_LOS_PROFESIONALES = "test/integracion/turnos-profesionales.test.ts";

/** Lo que declaran los turnos y sus servicios; `declaraciones.ts` lo junta. */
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
  moverTurno: {
    accion: "turnos.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_TURNOS,
        it: "mover un turno cancela el anterior y da el nuevo en un paso; repetido (a la vez o después) no duplica; si no entra, el anterior queda como estaba",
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
  crearServicioDeTurno: {
    accion: "turnos.configurar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_SERVICIOS,
        it: "cargar el mismo servicio dos veces (a la vez o después) deja uno y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  cambiarServicioDeTurno: {
    accion: "turnos.configurar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_SERVICIOS,
        it: "cambiar un servicio deja antes y después en la auditoría, y pedir lo que ya tiene no escribe",
      },
    },
  },
  asignarProfesionalAlServicio: {
    accion: "turnos.configurar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_SERVICIOS,
        it: "asignar dos veces lo mismo deja una fila y una auditoría; cambiarla guarda antes y después",
      },
    },
  },
  crearProfesional: {
    accion: "turnos.configurar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_PROFESIONALES,
        it: "cargar el mismo profesional dos veces (a la vez o después) deja uno y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  marcarTurnoAusente: {
    accion: "turnos.cancelar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_TURNOS,
        it: "«no vino»: libera la franja, deja rastro, no se repite y contra una cancelación gana uno solo",
      },
    },
  },
  cambiarProfesional: {
    accion: "turnos.configurar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_PROFESIONALES,
        it: "renombrar y dar de baja dejan antes y después, no cancelan sus turnos y desde ese día no recibe más",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
