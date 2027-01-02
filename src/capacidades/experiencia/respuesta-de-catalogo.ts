import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de negocio de la ficha de datos de un producto (ADR-016; A1, T2a): lo ÚNICO que sale hacia la pantalla cuando guardar los datos de un producto no
 * se puede por una regla del negocio. Cada uno tiene su texto en el catálogo (`catalogo.error.*`, salvo el del precio vigente, que es `catalogo.precio.vigente_ahora`), que ya está aprobado en la fila «Errores» de «Textos nuevos» de la maqueta
 * `productos.html` (09/11/2026), con una excepción: «Esta acción no está permitida» es el genérico (ya aprobado en esa misma maqueta). Cómo se llega de un error del módulo a
 * uno de estos lo decide `src/composicion/errores-de-catalogo.ts`.
 *
 * Previene: que un error del catálogo sin traducir salga como «inesperado» (con referencia, como si fuera un defecto) o que se invente un texto por cada regla del dominio.
 * Chequeo: `respuesta-de-catalogo.test.ts` (cada código con su texto exacto y su prefijo: `catalogo.error.` salvo la clave del precio vigente) y `respuesta.test.ts` (todo código tiene su texto).
 */
export const CLAVES_DE_ERRORES_DE_CATALOGO = {
  CATALOGO_NOMBRE_REPETIDO: "catalogo.error.nombre_repetido",
  CATALOGO_CODIGO_REPETIDO: "catalogo.error.codigo_repetido",
  // Dirección elegida de la carta (DEC-CAT-017): «Ese nombre ya está en uso» (dueño, 02/12/2026).
  CATALOGO_NOMBRE_DE_DIRECCION_EN_USO: "catalogo.error.nombre_de_direccion_en_uso",
  CATALOGO_SECCION_REPETIDA: "catalogo.error.seccion_repetida",
  CATALOGO_FAMILIA_REPETIDA: "catalogo.error.familia_repetida",
  // Nombre dentro de la familia (FAM-1): «Ya hay un producto con ese nombre en esta familia» (fila 173, 10/12/2026). Su clave es de la ficha de la familia, no de `catalogo.error.`.
  CATALOGO_NOMBRE_EN_FAMILIA_REPETIDO: "catalogo.familia.nombre_en_la_familia_repetido",
  CATALOGO_CODIGO_DE_BARRAS_INVALIDO: "catalogo.error.codigo_de_barras_invalido",
  CATALOGO_ELEGI_LA_ALICUOTA: "catalogo.error.elegi_la_alicuota",
  CATALOGO_FALTA_EL_NOMBRE: "catalogo.error.falta_el_nombre",
  // Precios (A1, T3): «Escribí un precio válido» está en la misma fila «Errores» de «Textos nuevos»; la frase del precio cambiado por otra persona la aprobó el dueño el 12/11/2026
  // (`decisiones-del-dueno-2026-11.md`, respuestas chicas, punto 5). Esta última lleva el importe vigente como parámetro (`PARAMETROS_DE_CATALOGO`).
  CATALOGO_PRECIO_INVALIDO: "catalogo.error.precio_invalido",
  CATALOGO_PRECIO_DESACTUALIZADO: "catalogo.precio.vigente_ahora",
  // Clasificación comercial (A14): «Primero desactivá lo que tiene adentro.» (DDD, fila del 12/11/2026, línea 92; DEC-0535), al desactivar un nodo con hijos activos.
  CATALOGO_PRIMERO_DESACTIVA: "catalogo.error.primero_desactiva",
  // Opciones (A13): «Una opción incluida no lleva recargo» es de la misma fila «Errores» de «Textos nuevos» de `productos.html` (09/11/2026).
  CATALOGO_INCLUIDA_CON_RECARGO: "catalogo.error.incluida_con_recargo",
  CATALOGO_CONSUMO_REPETIDO: "catalogo.error.insumo_ya_cargado",
  CATALOGO_CANTIDAD_INVALIDA: "catalogo.error.cantidad_mayor_que_cero",
  CATALOGO_SEGUNDA_VARIANTE: "catalogo.error.una_sola_variante",
  // Opciones, ficha de la opción (DEC-CAT-024; maqueta «Opciones del administrador» v3, aprobada por el dueño el 02/12/2026): la descripción inválida (bajo su campo) y que otra persona cambió las opciones o la ficha compartida.
  CATALOGO_DESCRIPCION_LARGA: "catalogo.error.descripcion_larga",
  CATALOGO_OPCIONES_DESACTUALIZADAS: "catalogo.error.otra_persona_cambio_las_opciones",
  // Promociones (E8-T10, PR-B; DEC-CAT-064): qué plato o lugar falla (el servidor manda solo posiciones; la pantalla pone los nombres) y que otra persona guardó antes.
  CATALOGO_PROMOCION_PLATO_INVALIDO: "catalogo.promocion.error_plato",
  CATALOGO_PROMOCION_LUGAR_INVALIDO: "catalogo.promocion.error_lugar",
  CATALOGO_PROMOCION_DESACTUALIZADA: "catalogo.promocion.error_desactualizada",
  // La ficha del producto, que es de toda la empresa, con una persona limitada a sus sucursales (DEC-PAN-138; texto de DEC-CAT-079).
  CATALOGO_NECESITA_TODAS_LAS_SUCURSALES: "catalogo.error.necesita_todas_las_sucursales",
  // «Sitio», que es de toda la empresa, con una persona limitada a sus sucursales (DEC-PAN-138; SUPUESTO, DEC-DOM-004).
  CATALOGO_SITIO_NECESITA_TODAS_LAS_SUCURSALES: "catalogo.error.sitio_pide_todas_las_sucursales",
  CATALOGO_SITIO_TEXTO_LARGO: "catalogo.error.sitio_texto_largo",
  CATALOGO_ACCION_NO_PERMITIDA: "catalogo.error.accion_no_permitida",
  // Ocultar (A15): los dos bloqueos con texto propio, aprobados por el dueño el 12/11/2026 (`productos.html:318`). Valen igual para desactivar.
  CATALOGO_PRODUCTO_CON_EXISTENCIA: "catalogo.error.primero_existencia_en_cero",
  CATALOGO_PRODUCTO_CON_CONTEO_ABIERTO: "catalogo.error.conteo_abierto_con_el_producto",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeCatalogo = keyof typeof CLAVES_DE_ERRORES_DE_CATALOGO;

/**
 * Los parámetros que un código del catálogo puede llevar hacia la pantalla (los marcadores de su texto): lista de permitidos por código; cualquier otro dato del error se descarta. Un código que
 * figura acá EXIGE sus parámetros: sin ellos válidos el núcleo (`respuesta.ts`) cae en el genérico, nunca muestra el marcador.
 * Previene: que el valor de un marcador viaje sin nombre de código o que un error arrastre datos internos. Chequeo: `respuesta-de-catalogo.test.ts` (coinciden con los marcadores del texto)
 * y `respuesta.test.ts` (se descartan los que no figuran y los que no son un decimal; sin ellos, el genérico).
 */
export const PARAMETROS_DE_CATALOGO: Readonly<
  Partial<Record<CodigoDeCatalogo, readonly string[]>>
> = {
  CATALOGO_PRECIO_DESACTUALIZADO: ["importe"],
  CATALOGO_PROMOCION_PLATO_INVALIDO: ["lugar", "plato"],
  CATALOGO_PROMOCION_LUGAR_INVALIDO: ["lugar"],
  CATALOGO_SITIO_TEXTO_LARGO: ["letras", "maximoDeLetras"],
};
