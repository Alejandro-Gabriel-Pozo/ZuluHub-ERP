import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_FAMILIAS = "test/integracion/familias-casos-de-uso.test.ts";
const ARCHIVO_DE_NOMBRE_EN_LA_FAMILIA = "test/integracion/familias-nombre-en-la-familia.test.ts";

/** Los casos de uso de las familias de productos (A8 y FAM-1): la acción que exigen y cómo se repiten sin duplicar. Viven aparte de `declaraciones.ts` para no pasar el tope de líneas. */
export const DECLARACIONES_DE_FAMILIAS = {
  crearFamilia: {
    accion: "productos.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_FAMILIAS,
        it: "crear: repetir con el mismo id deja una familia y una auditoría; con otro nombre, ID_REUTILIZADO",
      },
    },
  },
  editarFamilia: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_FAMILIAS,
        it: "editar: repetir el estado ya aplicado es yaEstaba aunque la versión esperada sea vieja, sin escribir ni auditar",
      },
    },
  },
  agregarProductoAFamilia: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_FAMILIAS,
        it: "agregar: el mismo producto dos veces es yaEstaba, sin escribir ni auditar la segunda",
      },
    },
  },
  quitarProductoDeFamilia: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_FAMILIAS,
        it: "quitar: quitar dos veces es yaEstaba, sin escribir ni auditar la segunda",
      },
    },
  },
  cambiarNombreEnLaFamilia: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_NOMBRE_EN_LA_FAMILIA,
        it: "cambiar: repetir el nombre ya puesto es yaEstaba aunque la versión esperada sea vieja, sin escribir ni auditar",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
