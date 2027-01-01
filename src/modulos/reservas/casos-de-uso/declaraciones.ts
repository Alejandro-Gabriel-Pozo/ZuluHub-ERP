import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";
import { PRECIO_Y_CUENTA } from "./declaraciones-de-precio-y-cuenta";

const DE_LOS_TURNOS = "test/integracion/turnos.test.ts";
const DE_LOS_TIPOS = "test/integracion/reservas-tipos-de-habitacion.test.ts";
const DE_LAS_HABITACIONES = "test/integracion/reservas-habitaciones.test.ts";
const DE_LOS_TIPOS_DE_EMPRESA = "test/integracion/reservas-tipos-de-empresa.test.ts";
const DE_LOS_BLOQUEOS = "test/integracion/reservas-bloqueos.test.ts";
const DE_LAS_RESERVAS = "test/integracion/reservas-reservas.test.ts";
const DE_LAS_ESTADIAS = "test/integracion/reservas-estadias.test.ts";
const DE_LOS_ARMADOS = "test/integracion/reservas-armados.test.ts";
const DEL_CLIENTE_DE_LA_ESTADIA = "test/integracion/reservas-estadia-cliente.test.ts";
const DEL_CLIENTE_DE_LA_RESERVA = "test/integracion/reservas-reserva-cliente.test.ts";

/**
 * Los casos de uso de los tipos de habitación, las habitaciones (Reservas, PR-1), los bloqueos y las estadías y la acción que cada uno exige al guard (cruce X1 de ADR-003), con cómo se repite sin duplicar
 * (ADR-015 §4) y la prueba que lo fija. Las altas y los cambios con vigencia llevan el id que manda la pantalla (`CLAVE_DE_IDEMPOTENCIA`); editar, por `SIN_CAMBIOS`; desactivar,
 * reactivar, dar de baja, levantar un bloqueo y los cambios de estado de una estadía, por estado (`YA_ESTABA`). El `satisfies` de `casos-de-uso.ts` exige que sean EXACTAMENTE los declarados.
 */
export const DECLARACIONES = {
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
  crearTipoDeEmpresa: {
    accion: "tipos_de_empresa.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_TIPOS_DE_EMPRESA,
        it: "crear un tipo de la empresa dos veces con el mismo id deja uno y una auditoría y devuelve yaExistia; con otro nombre, CLAVE_REUTILIZADA",
      },
    },
  },
  editarTipoDeEmpresa: {
    accion: "tipos_de_empresa.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_TIPOS_DE_EMPRESA,
        it: "renombrar con el nombre que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  darDeBajaTipoDeEmpresa: {
    accion: "tipos_de_empresa.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_TIPOS_DE_EMPRESA,
        it: "dar de baja dos veces devuelve yaEstaba la segunda sin escribir ni auditar de nuevo",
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
  crearReserva: {
    accion: "estadias.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_RESERVAS,
        it: "crear una reserva dos veces con el mismo id deja una sola, una por habitación y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarEstadia: {
    accion: "estadias.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "corrige los datos con control de versión; lo mismo que ya tiene es yaEstaba aunque la versión sea vieja; una estadía cerrada no se edita",
      },
    },
  },
  reprogramarEstadia: {
    accion: "estadias.reprogramar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "confirmada: cambia fechas y habitación, libera lo anterior y ocupa lo nuevo; pedir lo mismo es yaEstaba aunque la versión sea vieja",
      },
    },
  },
  registrarEntrada: {
    accion: "estadias.registrar_entrada",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "la entrada rige desde el día de la entrada hasta la noche anterior a la salida; registrarla dos veces es yaEstaba (una sola auditoría, también a la vez)",
      },
    },
  },
  registrarSalida: {
    accion: "estadias.registrar_salida",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "registrar la salida dos veces: la segunda devuelve yaEstaba y no escribe ni audita; sin haber entrado no se puede",
      },
    },
  },
  deshacerCambioDeEstadia: {
    accion: "estadias.ver",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-estadias-deshacer.test.ts",
        it: "quien la registró la deshace en el día; doble clic en deshacer: una sola anotación, la segunda es yaEstaba",
      },
    },
  },
  cancelarEstadia: {
    accion: "estadias.cancelar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "cancelar libera todas las noches (se pueden volver a vender), exige motivo y repetirlo es yaEstaba",
      },
    },
  },
  marcarNoShow: {
    accion: "estadias.marcar_no_show",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_ESTADIAS,
        it: "«no se presentó» recién desde el día de la entrada; libera todas las noches; repetirlo es yaEstaba",
      },
    },
  },
  crearArmado: {
    accion: "armados.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "crear un armado dos veces con el mismo id deja uno solo y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarArmado: {
    accion: "armados.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "editar un armado con el nombre que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  desactivarArmado: {
    accion: "armados.desactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "desactivar un armado dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  reactivarArmado: {
    accion: "armados.reactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "reactivar un armado dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  crearCama: {
    accion: "camas.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "crear una cama dos veces con el mismo id deja una sola y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarCama: {
    accion: "camas.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "editar una cama con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  desactivarCama: {
    accion: "camas.desactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "desactivar una cama dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  reactivarCama: {
    accion: "camas.reactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "reactivar una cama dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  definirCamasDelArmado: {
    accion: "armados.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "definir las camas de un armado con las que ya ofrece devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  definirArmadosDeLaHabitacion: {
    accion: "habitaciones.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "definir los armados de una habitación con los que ya admite devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  cambiarArmadoDeLaEstadia: {
    accion: "estadias.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LOS_ARMADOS,
        it: "cambiar el armado y la cama de una estadía a lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  vincularEstadiaConCliente: {
    accion: "estadias.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DEL_CLIENTE_DE_LA_ESTADIA,
        it: "repetir el mismo vínculo devuelve yaEstaba sin escribir ni auditar de nuevo",
      },
    },
  },
  vincularReservaConCliente: {
    accion: "estadias.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DEL_CLIENTE_DE_LA_RESERVA,
        it: "repetir el vínculo de la reserva devuelve yaEstaba sin escribir ni auditar de nuevo",
      },
    },
  },
  ...PRECIO_Y_CUENTA,
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
