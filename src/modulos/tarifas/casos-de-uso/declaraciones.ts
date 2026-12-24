import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const DE_LAS_COMPARTIDAS = "test/integracion/tarifas-compartidas.test.ts";
const DE_LAS_TARIFAS = "test/integracion/tarifas.test.ts";

/**
 * Los casos de uso de las tarifas (T2 de Reservas) y la acción que cada uno exige al guard (cruce X1 de ADR-003), con cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija. Las
 * altas y las cargas llevan el id que manda la pantalla (`CLAVE_DE_IDEMPOTENCIA`); editar, por `SIN_CAMBIOS`; pausar, reactivar y dar de baja, por estado (`YA_ESTABA`). El `satisfies` de
 * `casos-de-uso.ts` exige que sean EXACTAMENTE los declarados.
 */
export const DECLARACIONES = {
  crearTarifa: {
    accion: "tarifas.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "crear una tarifa dos veces con el mismo id deja una sola y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarTarifa: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "editar una tarifa con lo que ya tiene devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja",
      },
    },
  },
  pausarTarifa: {
    accion: "tarifas.pausar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "pausar y reactivar dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  reactivarTarifa: {
    accion: "tarifas.reactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "pausar y reactivar dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  agregarConcepto: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "agregar un concepto dos veces con el mismo id deja uno solo y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  quitarConcepto: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "quitar un concepto dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  agregarPeriodo: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "agregar un período dos veces con el mismo id deja uno solo y una auditoría, aunque la versión haya cambiado; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  darDeBajaPeriodo: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "dar de baja un período dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  cargarValores: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "cargar los mismos valores dos veces con los mismos ids deja una fila por valor y una auditoría por valor; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  cargarRegla: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "cargar una regla dos veces con el mismo id deja una sola fila y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  cargarFeriado: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "cargar un feriado dos veces con el mismo id deja uno solo y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  darDeBajaFeriado: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_TARIFAS,
        it: "dar de baja un feriado dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  vincularTarifa: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LAS_COMPARTIDAS,
        it: "vincular dos veces con las mismas claves deja una sola copia y una auditoría por tarifa; con otro pedido, CLAVE_REUTILIZADA",
      },
    },
  },
  desvincularTarifa: {
    accion: "tarifas.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LAS_COMPARTIDAS,
        it: "desvincular dos veces devuelve yaEstaba la segunda sin escribir ni auditar de nuevo",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
