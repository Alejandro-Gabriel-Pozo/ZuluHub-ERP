import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO = "test/integracion/combos-casos-de-uso.test.ts";

/**
 * Los casos de uso de los combos (E8, 0181) y la acción principal que cada uno exige al guard, sin acciones nuevas (DEC-CAT-057): `crearConjunto` exige además
 * `productos.cambiar_precio` (nace con su precio), pedida dentro del caso con las dos acciones. Cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija.
 */
export const DECLARACIONES_DE_CONJUNTOS = {
  crearConjunto: {
    accion: "productos.crear",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO,
        it: "crear dos veces el mismo combo (mismo id y contenido) deja un producto, un precio y una versión y devuelve yaExistia; con otro contenido, ID_REUTILIZADO",
      },
    },
  },
  guardarConjunto: {
    accion: "productos.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO,
        it: "guardar dos veces el mismo contenido no crea otra versión ni audita: yaExistia, aunque la versión esperada sea vieja",
      },
    },
  },
  pausarConjunto: {
    accion: "productos.desactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "pausar y reactivar dos veces es yaEstaba la segunda, sin escribir ni auditar",
      },
    },
  },
  reactivarConjunto: {
    accion: "productos.reactivar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "pausar y reactivar dos veces es yaEstaba la segunda, sin escribir ni auditar",
      },
    },
  },
  cambiarSaleEnLaCarta: {
    accion: "productos.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/conjunto-en-la-carta.test.ts",
        it: "prender la misma promoción dos veces es yaEstaba la segunda, sin escribir ni auditar",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
