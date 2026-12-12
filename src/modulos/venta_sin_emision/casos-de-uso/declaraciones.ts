import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_PRUEBAS = "test/integracion/venta-sin-emision-puntos-y-conceptos.test.ts";
const ARCHIVO_DE_PRUEBAS_DE_LOS_VINCULOS = "test/integracion/venta-sin-emision-vinculos.test.ts";
const ARCHIVO_DE_PRUEBAS_DE_LA_IMPORTACION =
  "test/integracion/venta-sin-emision-importacion.test.ts";
const ARCHIVO_DE_PRUEBAS_DE_LA_EXPORTACION =
  "test/integracion/venta-sin-emision-exportacion.test.ts";
const ARCHIVO_DE_PRUEBAS_DEL_COMPROBANTE =
  "test/integracion/venta-sin-emision-comprobantes.test.ts";

/**
 * Los casos de uso de los puntos de venta externos y los conceptos de «Comprobantes de venta cargados» (CVC-2b) y la acción que cada uno exige al guard (cruce X1 de ADR-003), con
 * cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija. Las altas llevan clave de idempotencia (crean una fila); desactivar y reactivar son idempotentes por estado
 * (`YA_ESTABA`); corregir un número inicial, por `SIN_CAMBIOS`. El `satisfies` de `casos-de-uso.ts` exige que sean EXACTAMENTE los declarados.
 */
export const DECLARACIONES = {
  crearConceptoDeVentaCargada: {
    accion: "ventas_cargadas.administrar_conceptos",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS,
        it: "crear un concepto dos veces con la misma clave deja uno solo y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  desactivarConceptoDeVentaCargada: {
    accion: "ventas_cargadas.administrar_conceptos",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS,
        it: "desactivar un concepto dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  altaDePuntoDeVentaExterno: {
    accion: "ventas_cargadas.administrar_puntos_de_venta",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS,
        it: "dar de alta un punto dos veces con la misma clave deja uno solo y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  desactivarPuntoDeVentaExterno: {
    accion: "ventas_cargadas.administrar_puntos_de_venta",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS,
        it: "desactivar un punto dos veces: la segunda devuelve yaEstaba y no escribe ni audita; la base fija quién y cuándo",
      },
    },
  },
  reactivarPuntoDeVentaExterno: {
    accion: "ventas_cargadas.administrar_puntos_de_venta",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS,
        it: "reactivar un punto dos veces: la segunda devuelve yaEstaba y no escribe ni audita; conserva la desactivación anterior",
      },
    },
  },
  corregirNumeroInicialDelPunto: {
    accion: "ventas_cargadas.administrar_puntos_de_venta",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS,
        it: "corregir el número inicial al valor que ya tiene devuelve yaEstaba y no escribe ni audita; a otro valor lo cambia y audita antes y después",
      },
    },
  },
  // CVC-2c: el comprobante.
  cargarComprobante: {
    accion: "ventas_cargadas.cargar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DEL_COMPROBANTE,
        it: "cargar un comprobante dos veces con la misma clave deja uno solo con sus líneas y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  completarComprobante: {
    accion: "ventas_cargadas.completar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DEL_COMPROBANTE,
        it: "completar un pendiente dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  anularComprobante: {
    accion: "ventas_cargadas.anular",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DEL_COMPROBANTE,
        it: "anular un comprobante dos veces: la segunda devuelve yaEstaba y no escribe ni audita; la base fija quién y cuándo",
      },
    },
  },
  corregirComprobante: {
    accion: "ventas_cargadas.corregir",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DEL_COMPROBANTE,
        it: "corregir dos veces con la misma clave deja una sola corrección y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  // CVC-4a: el vínculo con los cobros de caja.
  vincularCobrosAlComprobante: {
    accion: "ventas_cargadas.vincular_cobros",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DE_LOS_VINCULOS,
        it: "vincular dos veces los mismos cobros: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  desvincularCobroDelComprobante: {
    accion: "ventas_cargadas.corregir",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DE_LOS_VINCULOS,
        it: "desvincular dos veces el mismo cobro: la segunda devuelve yaEstaba y no escribe ni audita; quedan quién, cuándo y el motivo",
      },
    },
  },
  // CVC-7b: importar comprobantes de ARCA. Subir el mismo archivo devuelve la misma importación; el lote tiene la clave primaria como idempotencia.
  previsualizarImportacion: {
    accion: "ventas_cargadas.importar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DE_LA_IMPORTACION,
        it: "subir dos veces el mismo archivo devuelve la misma importación y una sola auditoría",
      },
    },
  },
  confirmarUnLoteDeImportacion: {
    accion: "ventas_cargadas.importar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DE_LA_IMPORTACION,
        it: "confirmar dos veces el mismo lote deja uno solo: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  // CVC-5: lee y deja su registro de auditoría; no cambia ningún comprobante. Sin acción nueva: `ventas_cargadas.exportar` (gerente y administrador; DEC-CVC-043).
  exportarComprobantesCargados: {
    accion: "ventas_cargadas.exportar",
    repeticion: {
      regla: "NO_APLICA",
      motivo:
        "Es una lectura: repetirla devuelve las mismas filas y no cambia ningún comprobante; cada exportación deja su propio registro de auditoría (quién, cuándo, la sucursal, el período y cuántas filas, sin los datos).",
      prueba: {
        archivo: ARCHIVO_DE_PRUEBAS_DE_LA_EXPORTACION,
        it: "exportar dos veces el mismo período da las mismas filas, deja dos registros de auditoría sin los datos y no cambia ningún comprobante",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
