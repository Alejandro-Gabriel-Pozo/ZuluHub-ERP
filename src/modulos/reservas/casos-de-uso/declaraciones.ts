import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const DE_LOS_TIPOS = "test/integracion/reservas-tipos-de-habitacion.test.ts";
const DE_LAS_HABITACIONES = "test/integracion/reservas-habitaciones.test.ts";
const DE_LOS_BLOQUEOS = "test/integracion/reservas-bloqueos.test.ts";
const DE_LAS_ESTADIAS = "test/integracion/reservas-estadias.test.ts";

/**
 * Los casos de uso de los tipos de habitación, las habitaciones (Reservas, PR-1), los bloqueos y las estadías y la acción que cada uno exige al guard (cruce X1 de ADR-003), con cómo se repite sin duplicar
 * (ADR-015 §4) y la prueba que lo fija. Las altas y los cambios con vigencia llevan el id que manda la pantalla (`CLAVE_DE_IDEMPOTENCIA`); editar, por `SIN_CAMBIOS`; desactivar,
 * reactivar, dar de baja, levantar un bloqueo y los cambios de estado de una estadía, por estado (`YA_ESTABA`). El `satisfies` de `casos-de-uso.ts` exige que sean EXACTAMENTE los declarados.
 */
export const DECLARACIONES = {
  crearTipoDeHabitacion: {
    accion: "tipos_de_habitacion.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_TIPOS,
        it: "crear un tipo dos veces con el mismo id deja uno solo, una capacidad y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarTipoDeHabitacion: {
    accion: "tipos_de_habitacion.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_TIPOS,
        it: "editar un tipo con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  cambiarCapacidadDelTipo: {
    accion: "tipos_de_habitacion.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_TIPOS,
        it: "cambiar la capacidad dos veces con el mismo id deja una sola fila nueva y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  desactivarTipoDeHabitacion: {
    accion: "tipos_de_habitacion.desactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_TIPOS,
        it: "desactivar un tipo dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  reactivarTipoDeHabitacion: {
    accion: "tipos_de_habitacion.reactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_TIPOS,
        it: "reactivar un tipo dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  crearHabitacion: {
    accion: "habitaciones.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_HABITACIONES,
        it: "crear una habitación dos veces con el mismo id deja una sola, con un tipo y una auditoría, y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarHabitacion: {
    accion: "habitaciones.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LAS_HABITACIONES,
        it: "editar una habitación con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  moverHabitacionDeTipo: {
    accion: "habitaciones.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_HABITACIONES,
        it: "cambiar el tipo dos veces con el mismo id deja una sola asignación nueva y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  darDeBajaHabitacion: {
    accion: "habitaciones.dar_de_baja",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_HABITACIONES,
        it: "dar de baja una habitación dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  reactivarHabitacion: {
    accion: "habitaciones.reactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_HABITACIONES,
        it: "reactivar una habitación dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  crearBloqueo: {
    accion: "bloqueos.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_BLOQUEOS,
        it: "bloquear dos veces con el mismo id deja un solo bloqueo, una ocupación y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  levantarBloqueo: {
    accion: "bloqueos.levantar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_BLOQUEOS,
        it: "levantar un bloqueo dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  crearEstadia: {
    accion: "estadias.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "crear una estadía dos veces con el mismo id deja una sola, una ocupación y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarEstadia: {
    accion: "estadias.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "editar una estadía con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  reprogramarEstadia: {
    accion: "estadias.reprogramar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "reprogramar una estadía a lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  registrarEntrada: {
    accion: "estadias.registrar_entrada",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "registrar la entrada dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  registrarSalida: {
    accion: "estadias.registrar_salida",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "registrar la salida dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  cancelarEstadia: {
    accion: "estadias.cancelar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "cancelar una estadía dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  marcarNoShow: {
    accion: "estadias.marcar_no_show",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "marcar que no se presentó dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
