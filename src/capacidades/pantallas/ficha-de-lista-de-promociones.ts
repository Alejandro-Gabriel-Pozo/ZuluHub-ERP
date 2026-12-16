import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «PROMOCIONES» (E8-T10, PR-A; DDD:174: toda pantalla nueva nace con ficha): la lista de promociones (`/catalogo/promociones`) con «Desactivar» y «Reactivar» por fila, para quien
 * tiene `productos.ver` (los tres roles: quien opera las ve y no las cambia). Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba
 * `test/web/ficha-de-lista-de-promociones.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú, para que no se desfase. No crea acciones ni permisos: declara los que ya
 * existen (`productos.ver`, `productos.desactivar` y `productos.reactivar`, los que exigen las consultas y `pausarConjunto` / `reactivarConjunto`). «Nueva promoción» es un enlace a la pantalla de alta
 * (ver `ficha-de-nueva-promocion.ts`), no un botón con acción. «Editar» es un enlace a la pantalla de la promoción (ver `ficha-de-editar-promocion.ts`), solo para quien puede editar productos. El aviso «Guardado» y la fila resaltada llegan al volver de «Nueva promoción» (`?guardado=1&nueva=<id>`).
 *
 * BOTONES: «Desactivar» o «Reactivar» por fila (sin permiso salen apagados, no desaparecen: el guard decide). MODALES: ninguno. ESTADOS: una fila por promoción, también las desactivadas (con su marca
 * «Desactivado»); sin promociones, «Todavía no hay promociones.»; ante cualquier falla o sin permiso, el mensaje genérico, sin filas. Repetir el toque no duplica ni deshace (fija un estado, no alterna).
 * SUPUESTO (DEC-CAT-063): sin paginación visible; la lista junta hasta 500 promociones y con más sale el mensaje genérico.
 * Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */

const DEL_DUENO = {
  decidio:
    "el dueño, 15/12/2026, en la sesión («Autorizo los tres PR de Promociones») y vía Padre («Aprobada la maqueta con tus recomendaciones», con sus cinco respuestas): la maqueta «Promociones: lista, guardado, errores y lugar a elegir»; DEC-CAT-063",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Promociones: lista, guardado, errores y lugar a elegir» (artefacto de Claude aprobado el 15/12/2026, tabla «Textos nuevos») y arquitectura/decisiones/registro/DEC-CAT-063.json",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño (texto ya aprobado y en uso: «Promociones» DEC-CAT-056; «Nombre», «Precio», «Desactivar», «Reactivar» y «Desactivado» del catálogo), reutilizado sin cambios; DEC-CAT-063",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Promociones: lista, guardado, errores y lugar a elegir» (nota «Ya aprobados y reusados») y arquitectura/decisiones/registro/DEC-CAT-056.json y DEC-CAT-063.json",
} as const;
const USO_DE_LA_LISTA = "modelo-de-lista-de-promociones.ts (armarLaListaDePromociones)";
const USO_DE_LA_PANTALLA = "PantallaDeListaDePromociones.tsx";

export const FICHA_DE_LISTA_DE_PROMOCIONES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/promociones/page.tsx",
    "apps/web/app/s/app/acciones-de-promociones.ts",
    "apps/web/servidor/promociones.ts",
    "apps/web/ui/plantillas/promociones/PantallaDeListaDePromociones.tsx",
    "apps/web/ui/plantillas/promociones/modelo-de-lista-de-promociones.ts",
  ],
  rutas: ["/catalogo/promociones"],
  titulo: "catalogo.promocion.menu",
  acceso: "productos.ver",
  botones: [
    {
      id: "desactivar",
      texto: "catalogo.accion.desactivar",
      hace: { envia: "productos.desactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reactivar",
      texto: "catalogo.accion.reactivar",
      hace: { envia: "productos.reactivar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.promocion.menu": {
      usos: ["page.tsx (título de la pantalla)"],
      fuente: YA_APROBADO,
    },
    "catalogo.promocion.titulo": {
      usos: [USO_DE_LA_LISTA + " (enlace «Nueva promoción»)"],
      fuente: YA_APROBADO,
    },
    "catalogo.dato.nombre": { usos: [USO_DE_LA_PANTALLA + " (encabezado)"], fuente: YA_APROBADO },
    "catalogo.promocion.precio": {
      usos: [USO_DE_LA_PANTALLA + " (encabezado)"],
      fuente: YA_APROBADO,
    },
    "catalogo.promocion.lugares": {
      usos: [USO_DE_LA_PANTALLA + " (encabezado)"],
      fuente: DEL_DUENO,
    },
    "catalogo.promocion.vacia": {
      usos: [USO_DE_LA_PANTALLA + " (sin promociones)"],
      fuente: DEL_DUENO,
    },
    "catalogo.ficha.guardada": {
      usos: ["page.tsx (aviso «Guardado» una vez, al volver de «Nueva promoción»)"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.editar": {
      usos: [USO_DE_LA_LISTA + " (enlace «Editar» de cada fila)"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.desactivar": { usos: [USO_DE_LA_LISTA], fuente: YA_APROBADO },
    "catalogo.accion.reactivar": { usos: [USO_DE_LA_LISTA], fuente: YA_APROBADO },
    "catalogo.estado.desactivado": { usos: [USO_DE_LA_LISTA + " (marca)"], fuente: YA_APROBADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
