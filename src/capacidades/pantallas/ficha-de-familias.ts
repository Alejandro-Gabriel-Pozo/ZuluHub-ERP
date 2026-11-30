import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «FAMILIAS» (DDD:174: toda pantalla nueva nace con ficha), primera pieza: la lista de familias de productos (`/catalogo/familias`) con «Desactivar» y «Reactivar» por fila. Una ruta,
 * para quien tiene `productos.ver` (los tres roles: quien opera las ve y no las cambia). Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba
 * `test/web/ficha-de-familias.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú, para que no se desfase. No crea acciones ni permisos: declara los que ya existen (`productos.ver`
 * y `productos.editar`). La ficha de cada familia (miembros) y los interruptores «Agrupar en la carta» y «Agrupar en el POS» son las piezas siguientes: acá no hay campos.
 *
 * BOTONES: «Desactivar» o «Reactivar» por fila (envían `productos.editar`; sin permiso salen apagados, no desaparecen: el guard decide). MODALES: ninguno. ESTADOS: una fila por familia, también las
 * desactivadas (con su marca «Desactivado»); ante cualquier falla o sin permiso, el mensaje genérico, sin filas. Repetir el toque no duplica ni deshace.
 * SUPUESTO (DEC-CAT-007, declarado, reversible): el botón va en la fila de la lista; la maqueta `familias.html` no dibuja desactivar en la familia. Revertirlo cuesta mover el botón a la ficha de la familia.
 *
 * Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */

/** Lo que el dueño aprobó de la maqueta de familias (12/11/2026) y los rótulos del menú (13/11/2026); DEC-CAT-007 lo asienta. */
const DE_LA_MAQUETA = {
  decidio:
    "el dueño, 12/11/2026 («Sí, aprobado, integrá todo»: maqueta `familias.html`) y 13/11/2026 (rótulos del menú: «Familias»); DEC-CAT-007",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta familias.html (vista «Lista») y decisiones-del-dueno-2026-11.md (filas del 12/11/2026 y del 13/11/2026)",
} as const;

/** El singular de la cantidad, que se suma por delegación de textos (fila 173; DEC-CAT-007). */
const ETIQUETA_DELEGADA = {
  decidio:
    "el dueño, por la delegación de textos del 15/11/2026 (DDD:173; etiqueta simple, sin dinero, permisos ni fiscal); DEC-CAT-007",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173 (delegación de textos); inventario de textos de la pantalla Familias",
} as const;

/** Un texto que ya existía en el catálogo y se reusa sin cambios (una regla, un lugar). */
const REUSADO = {
  decidio: "el dueño (texto ya aprobado y en uso en el catálogo, reutilizado sin cambios)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta productos.html y productos-secciones.html y decisiones-del-dueno-2026-11.md (textos ya aprobados de Catálogo)",
} as const;

const USO_DE_LA_LISTA = "modelo-de-familias.ts (armarLaListaDeFamilias)";

export const FICHA_DE_FAMILIAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/familias/page.tsx",
    "apps/web/app/s/app/acciones-de-familias.ts",
    "apps/web/servidor/familias.ts",
    "apps/web/ui/plantillas/catalogo/PantallaDeListaDeFamilias.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-familias.ts",
    "src/composicion/familias-web.ts",
    "src/composicion/entradas-de-familias.ts",
  ],
  rutas: ["/catalogo/familias"],
  titulo: "catalogo.familia.titulo",
  acceso: "productos.ver",
  botones: [
    {
      id: "desactivar",
      texto: "catalogo.accion.desactivar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reactivar",
      texto: "catalogo.accion.reactivar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.familia.titulo": {
      usos: ["título de la pantalla", "fila del menú de Catálogo (grupo Carta)"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.familia.productos": { usos: [USO_DE_LA_LISTA], fuente: DE_LA_MAQUETA },
    "catalogo.familia.un_producto": { usos: [USO_DE_LA_LISTA], fuente: ETIQUETA_DELEGADA },
    "catalogo.accion.desactivar": { usos: ["botón de cada familia activa"], fuente: REUSADO },
    "catalogo.accion.reactivar": { usos: ["botón de cada familia desactivada"], fuente: REUSADO },
    "catalogo.estado.desactivado": { usos: ["marca de la familia desactivada"], fuente: REUSADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
