import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_CARTA = "test/integracion/carta-publica-casos-de-uso.test.ts";
const ARCHIVO_DE_SECCIONES = "test/integracion/catalogo-casos-de-uso.test.ts";
const ARCHIVO_DE_ORDEN = "test/integracion/familias-orden.test.ts";
const ARCHIVO_DE_SECCION_DEL_PRODUCTO = "test/integracion/secciones-web.test.ts";
const ARCHIVO_DE_CUENTAS_DE_IMAGEN = "test/integracion/cuentas-de-imagen-casos-de-uso.test.ts";

/**
 * Los casos de uso de la carta (cómo se presenta el catálogo al público: la carta pública, sus secciones, el orden de sus renglones y el botón «Ocultar») y la acción
 * que cada uno exige al guard (cruce X1 de ADR-003), con cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija. Mudados de `catalogo` (decisión del dueño,
 * separar la carta en su propio módulo: ver el registro de decisiones, familia CAT); operan sobre las MISMAS tablas del catálogo, por su contrato público
 * (`catalogo/publico.ts`), así que la acción de cada uno es la que ya tenían ahí.
 */
export const DECLARACIONES = {
  ocultarProducto: {
    accion: "vidrieras.marcar_disponibilidad",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_CARTA,
        it: "D-4: ocultar dos veces deja una fila y la segunda es yaEstaba sin auditar; true, false, false deja el producto visible",
      },
    },
  },
  guardarCartaPublica: {
    accion: "vidrieras.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_CARTA,
        it: "C-1: guardarCartaPublica con el mismo id dos veces deja UNA carta, un solo código y una entrada de auditoría; la segunda es yaExistia",
      },
    },
  },
  crearSeccionDeCarta: {
    accion: "productos.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_SECCIONES,
        it: "secciones: repetir crearSeccionDeCarta con el mismo id deja una sección",
      },
    },
  },
  editarSeccionDeCarta: {
    accion: "productos.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO_DE_SECCIONES,
        it: "secciones: repetir editarSeccionDeCarta ya aplicada devuelve lo vigente sin escribir",
      },
    },
  },
  desactivarSeccionDeCarta: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_SECCIONES,
        it: "secciones: desactivar dos veces es ok y no audita la segunda; el producto elige una sección activa y desactivarla no lo toca",
      },
    },
  },
  reactivarSeccionDeCarta: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_CARTA,
        it: "L-7: desactivar y reactivar una sección devuelve sus productos a la carta sin editar ninguno; repetir cada una es yaEstaba",
      },
    },
  },
  reordenarSeccionesDeCarta: {
    accion: "productos.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO_DE_CARTA,
        it: "C-4: repetir el reordenamiento ya aplicado es SIN_CAMBIOS: no sube ninguna versión ni audita, aunque las versiones sean viejas",
      },
    },
  },
  ordenarRenglonesDeSeccion: {
    accion: "productos.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO_DE_ORDEN,
        it: "ordenar: repetir el orden ya aplicado es yaEstaba aunque la versión del orden sea vieja, sin escribir ni auditar",
      },
    },
  },
  destacarRenglon: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_ORDEN,
        it: "destacar: encender dos veces la misma estrella es yaEstaba, sin escribir ni auditar la segunda",
      },
    },
  },
  /**
   * Nuevo (separación de la carta): a qué sección de la carta pertenece un producto. Antes lo absorbía `editarProducto` (catálogo) como un campo más de la ficha;
   * ahora lo llama un caso de uso propio de la carta, con el mismo permiso que tenía (`productos.editar`: SUPUESTO (DEC-CAT-046), no se crea un permiso nuevo para esto en
   * esta tarea — ver el registro de decisiones). Usan este caso de uso tanto la ficha del producto («Guardar», en dos escrituras atómicas) como «Agregar»/«Quitar»
   * de la pantalla de secciones.
   */
  editarSeccionDeCartaDeProducto: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_SECCION_DEL_PRODUCTO,
        it: "editarSeccionDeCartaDeProducto: repetir la misma sección (o el mismo null) es yaEstaba, sin escribir ni auditar, aunque la versión esperada sea vieja",
      },
    },
  },
  /** La foto de un producto en la carta en línea (DEC-CAT-044). Mudado de `catalogo` a `carta` (separación de la carta, decisión del dueño): mismo permiso y misma repetición que tenía ahí. */
  editarFotoDeProducto: {
    accion: "productos.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO_DE_CUENTAS_DE_IMAGEN,
        it: "repetir el mismo editarFotoDeProducto ya aplicado es SIN_CAMBIOS: no reescribe la foto ni audita de nuevo (idempotencia; doble clic)",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
