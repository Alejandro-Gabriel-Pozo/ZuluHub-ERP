import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «FAMILIAS» (DDD:174: toda pantalla nueva nace con ficha), primera pieza: la lista de familias de productos (`/catalogo/familias`) con «Desactivar» y «Reactivar» por fila. Una ruta,
 * para quien tiene `productos.ver` (los tres roles: quien opera las ve y no las cambia). Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba
 * `test/web/ficha-de-familias.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú, para que no se desfase. No crea acciones ni permisos: declara los que ya existen (`productos.ver`
 * y `productos.editar`). LA FICHA DE CADA FAMILIA (`/catalogo/familias/[id]`, DEC-CAT-009): los interruptores «Agrupar en la carta» y «Agrupar en el POS» con «Guardar» (datos `agrupar-familia-en-carta` y `agrupar-familia-en-pos`),
 * los productos de la familia con «Quitar» (pide «¿Quitar? Sale suelto en la carta y en el POS.» y recién «Sí, quitar» envía; «No» vuelve atrás) y «Agregar producto» (`/catalogo/familias/[id]/agregar`: la misma
 * pantalla de agregar de «Secciones», con buscador y candidatos). NO incluye (otra pieza, a pedido): los precios por medida, la vista previa «En la carta» y «En el POS», «Aplicar el precio por medida a toda la familia»
 * ni nada de más. CREAR Y RENOMBRAR (DEC-CAT-010, pedido aceptado por el dueño el 30/11/2026): «Nueva familia» (`/catalogo/familias/nueva`, al final de la lista) y «Nombre» en la ficha
 * (`/catalogo/familias/[id]/nombre`): el mismo formulario del nombre que las secciones de la carta (dato `nombre-de-familia`), con «Cancelar» y «Guardar». Textos nuevos: «Nueva familia» y «Ya existe una
 * familia con ese nombre» (por analogía con las secciones, pendientes de OK); el resto reusa lo aprobado.
 *
 * BOTONES: «Desactivar» o «Reactivar» por fila de la lista; en la ficha, «Guardar» (interruptores), «Quitar» por producto y «Agregar producto» (solo con permiso) (envían `productos.editar`; sin permiso salen apagados, no desaparecen: el guard decide). MODALES: ninguno. ESTADOS: una fila por familia, también las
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
const USO_DE_LA_FICHA = "modelo-de-familia.ts (armarLaFichaDeFamilia)";

/** Los cinco textos de la ficha de una familia que se suman de la maqueta (`familias.html`, 12/11/2026); DEC-CAT-009. */
const DE_LA_MAQUETA_FICHA = {
  decidio:
    "el dueño, 12/11/2026 («Sí, aprobado, integrá todo»: maqueta `familias.html`, tablas «Textos por aprobar» y «Textos que se reutilizan»); DEC-CAT-009",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta familias.html (vista «Ficha») y decisiones-del-dueno-2026-11.md (fila del 12/11/2026)",
} as const;

/** Los dos textos de «Nueva familia» y «Renombrar» que no están en la maqueta: se suman por delegación (fila 173), por analogía con «Nueva sección» y «Ya existe una sección con ese nombre»; DEC-CAT-010. */
const DEL_NOMBRE = {
  decidio:
    "el dueño, por la delegación de textos del 15/11/2026 (DDD:173; etiqueta y aviso simples, sin dinero, permisos ni fiscal), en el pedido que aceptó el 30/11/2026 (crear y renombrar familias); DEC-CAT-010",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173 (delegación de textos); misma forma que `sec.nueva` y `sec.duplicada` de productos-secciones.html (líneas 329 y 333)",
} as const;

/** Los cuatro textos del nombre dentro de la familia (FAM-1): aceptados por delegación (fila 173, Padre, 10/12/2026; no cambian dinero, permisos ni fiscal); DEC-CAT-030. */
const DEL_NOMBRE_EN_LA_FAMILIA = {
  decidio:
    "el dueño, por la delegación de textos del 15/11/2026 (DDD:173; etiquetas y aviso simples, sin dinero, permisos ni fiscal), aplicada el 10/12/2026; DEC-CAT-030",
  donde:
    "Pedernal-docs FICHA-FAM-familias-en-la-carta-publica-y-en-el-pos, sección 6.B (inventario de textos); decisiones-del-dueno-2026-11.md, fila 173",
} as const;

/** Los cuatro textos del selector de cómo se muestra la familia en la carta: aceptados por delegación (fila 173, Padre, 10/12/2026; no cambian dinero, permisos ni fiscal); DEC-CAT-034. */
const DEL_SELECTOR = {
  decidio:
    "el dueño, por la delegación de textos del 15/11/2026 (DDD:173; etiquetas simples, sin dinero, permisos ni fiscal), aplicada el 10/12/2026 sobre sus palabras «Si selector»; DEC-CAT-034",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 173; mensaje del dueño del 10/12/2026 («Descripción», «Tabla» y «En fila» son sus nombres de las tres formas)",
} as const;

/** El texto del orden por precio lo aprobó el dueño con sus palabras (11/12/2026, «Sí, aprobado, empezá por la 1»); DEC-CAT-039. */
const DEL_ORDEN_POR_PRECIO = {
  decidio:
    "el dueño, 11/12/2026 («Sí, aprobado, empezá por la 1»): el texto «Mayor precio primero»; DEC-CAT-039",
  donde:
    "Pedernal-docs, informe de orden de carta (opción 1) y mensaje del dueño del 11/12/2026, vía el orquestador",
} as const;

const USO_DEL_NOMBRE = "modelo-de-nombre-de-familia.ts (armarElFormularioDeNombreDeFamilia)";

export const FICHA_DE_FAMILIAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/familias/page.tsx",
    "apps/web/app/s/app/acciones-de-familias.ts",
    "apps/web/servidor/familias.ts",
    "apps/web/ui/plantillas/catalogo/PantallaDeListaDeFamilias.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-familias.ts",
    "apps/web/app/s/app/(operacion)/catalogo/familias/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/familias/[id]/agregar/page.tsx",
    "apps/web/app/s/app/acciones-de-familia.ts",
    "apps/web/servidor/familia.ts",
    "apps/web/ui/plantillas/catalogo/PantallaDeLaFamilia.tsx",
    "apps/web/ui/plantillas/catalogo/CambiosDeLaFamilia.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeInterruptoresDeFamilia.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/ListaDeMiembrosDeFamilia.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeNombreEnLaFamilia.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/PantallaDeAgregarAFamilia.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-familia.ts",
    "src/composicion/familias-web.ts",
    "src/composicion/entradas-de-familias.ts",
    "src/composicion/miembros-de-familia-web.ts",
    "src/composicion/entradas-de-miembros-de-familia.ts",
    "apps/web/app/s/app/(operacion)/catalogo/familias/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/familias/[id]/nombre/page.tsx",
    "apps/web/app/s/app/acciones-de-nombre-de-familia.ts",
    "apps/web/servidor/nombre-de-familia.ts",
    "apps/web/ui/plantillas/catalogo/FormularioDeNombreDeFamilia.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-nombre-de-familia.ts",
    "src/composicion/nombre-de-familia-web.ts",
    "src/composicion/entradas-de-nombre-de-familia.ts",
  ],
  rutas: [
    "/catalogo/familias",
    "/catalogo/familias/[id]",
    "/catalogo/familias/[id]/agregar",
    "/catalogo/familias/nueva",
    "/catalogo/familias/[id]/nombre",
  ],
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
    {
      id: "guardar-interruptores",
      texto: "caja.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "quitar",
      texto: "catalogo.accion.quitar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-producto",
      texto: "catalogo.seccion.agregar_producto",
      hace: { navega: "/catalogo/familias/[id]/agregar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-nombre-en-la-familia",
      texto: "caja.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "nueva-familia",
      texto: "catalogo.familia.nueva",
      hace: { navega: "/catalogo/familias/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "nombre-de-la-familia",
      texto: "catalogo.dato.nombre",
      hace: { navega: "/catalogo/familias/[id]/nombre" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-nombre",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "salon.texto.plano_editor_aviso_sin_guardar": {
      usos: ["aviso junto a «Agregar producto» con interruptores sin guardar"],
      fuente: REUSADO,
    },
    "catalogo.familia.titulo": {
      usos: ["título de la pantalla", "fila del menú de Catálogo (grupo Carta)"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.familia.productos": { usos: [USO_DE_LA_LISTA], fuente: DE_LA_MAQUETA },
    "catalogo.familia.un_producto": { usos: [USO_DE_LA_LISTA], fuente: ETIQUETA_DELEGADA },
    "catalogo.accion.desactivar": { usos: ["botón de cada familia activa"], fuente: REUSADO },
    "catalogo.accion.reactivar": { usos: ["botón de cada familia desactivada"], fuente: REUSADO },
    "catalogo.estado.desactivado": {
      usos: ["marca de la familia desactivada", "marca de un producto desactivado de la ficha"],
      fuente: REUSADO,
    },
    "catalogo.familia.agrupar_en_carta": { usos: [USO_DE_LA_FICHA], fuente: DE_LA_MAQUETA_FICHA },
    "catalogo.familia.agrupar_en_pos": { usos: [USO_DE_LA_FICHA], fuente: DE_LA_MAQUETA_FICHA },
    "catalogo.familia.pregunta_quitar": { usos: [USO_DE_LA_FICHA], fuente: DE_LA_MAQUETA_FICHA },
    "catalogo.familia.si_quitar": { usos: [USO_DE_LA_FICHA], fuente: DE_LA_MAQUETA_FICHA },
    "catalogo.familia.no_quitar": { usos: [USO_DE_LA_FICHA], fuente: DE_LA_MAQUETA_FICHA },
    "catalogo.accion.quitar": { usos: ["botón de cada producto de la ficha"], fuente: REUSADO },
    "catalogo.seccion.agregar_producto": {
      usos: ["enlace de la ficha", "título de la pantalla de agregar"],
      fuente: REUSADO,
    },
    "caja.accion.guardar": { usos: ["botón de los interruptores de la ficha"], fuente: REUSADO },
    "catalogo.accion.cancelar": { usos: ["enlace de la pantalla de agregar"], fuente: REUSADO },
    "catalogo.lista.buscar": { usos: ["buscador de la pantalla de agregar"], fuente: REUSADO },
    "catalogo.estado.falta_completar": {
      usos: ["marca de un candidato que no se puede elegir"],
      fuente: REUSADO,
    },
    "catalogo.familia.nombre_en_la_familia": {
      usos: ["etiqueta del campo de cada producto de la ficha"],
      fuente: DEL_NOMBRE_EN_LA_FAMILIA,
    },
    "catalogo.familia.ayuda_nombre_en_la_familia": {
      usos: ["ayuda del campo de cada producto de la ficha"],
      fuente: DEL_NOMBRE_EN_LA_FAMILIA,
    },
    "catalogo.familia.nombre_en_la_familia_repetido": {
      usos: ["error del campo «Nombre dentro de la familia»"],
      fuente: DEL_NOMBRE_EN_LA_FAMILIA,
    },
    "catalogo.familia.nombre_completo": {
      usos: ["línea bajo el producto que tiene nombre dentro de la familia"],
      fuente: DEL_NOMBRE_EN_LA_FAMILIA,
    },
    "catalogo.familia.forma_en_la_carta": {
      usos: ["nombre del grupo de opciones de la ficha"],
      fuente: DEL_SELECTOR,
    },
    "catalogo.familia.forma_descripcion": {
      usos: ["opción «Descripción» del grupo de la ficha"],
      fuente: DEL_SELECTOR,
    },
    "catalogo.familia.forma_tabla": {
      usos: ["opción «Tabla» del grupo de la ficha"],
      fuente: DEL_SELECTOR,
    },
    "catalogo.familia.forma_en_fila": {
      usos: ["opción «En fila» del grupo de la ficha"],
      fuente: DEL_SELECTOR,
    },
    "catalogo.familia.mayor_precio_primero": {
      usos: ["casilla de la ficha: los productos de la familia salen de mayor a menor precio"],
      fuente: DEL_ORDEN_POR_PRECIO,
    },
    "catalogo.familia.nueva": { usos: ["enlace al final de la lista"], fuente: DEL_NOMBRE },
    "catalogo.error.familia_repetida": {
      usos: ["error del campo nombre al crear o renombrar"],
      fuente: DEL_NOMBRE,
    },
    "catalogo.dato.nombre": {
      usos: ["enlace de la ficha", "etiqueta del campo del nombre"],
      fuente: REUSADO,
    },
    "catalogo.accion.guardar": { usos: [USO_DEL_NOMBRE], fuente: REUSADO },
    "catalogo.error.falta_el_nombre": {
      usos: ["error del campo nombre al guardar vacío"],
      fuente: REUSADO,
    },
    "catalogo.seccion.volver_a_la_lista": {
      usos: ["nombre accesible de la flecha ‹ del formulario del nombre"],
      fuente: REUSADO,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["enlace de la página siguiente de la pantalla de agregar"],
      fuente: REUSADO,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
