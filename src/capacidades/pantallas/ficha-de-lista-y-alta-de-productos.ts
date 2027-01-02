import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA LISTA DE PRODUCTOS Y DE SU ALTA (DDD:174: toda pantalla tiene su ficha). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-productos-y-produccion.test.ts`. La fuente de cada texto es la que dice el catálogo de textos, citada tal cual. Los botones sin permiso salen apagados o no se ofrecen:
 * es una ayuda, decide el servidor. Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const FUENTE_1 = {
  decidio: "según el catálogo: «MEDIOS, tabla ‹(reutilizados)›: el estado de cada tarjeta.»",
  donde: "src/capacidades/vocabulario/catalogo-caja.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Lista y ficha›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    "según el catálogo: «productos.html, sección ‹Textos aprobados: Alícuota de IVA›: las seis alícuotas de ARCA, en este orden y sin ‹IVA› (dueño, 12/11/2026, ‹Recomendadas en todas, aprobado›, decisiones-del-dueno-2026-11.md…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Las descripciones cortas de cada clase (lo que muestra ‹¿Qué es?› en el alta, debajo del desplegable): fuente `productos.html`, constante `CLASES` (línea 423), tercer elemento de cada fila…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «productos.html, ‹Textos nuevos›: fila ‹Clase, compra y alta rápida› (‹¿Qué es?›, ‹Todos›) y la fila ‹Materia prima · Insumo · Reventa · Elaborado · Producto vendible›, cuyas descripciones ‹son las de la decisión 69, ya aprobadas›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio:
    "según el catálogo: « Los textos de ‹Códigos de producto› (prefijo `catalogo.codigos.`), en su propio archivo para que `catalogo-catalogo.ts` no pase el tope de líneas por archivo…»",
  donde: "src/capacidades/vocabulario/textos-de-codigos-de-producto.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio:
    "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Datos› (sin ‹Categoría›: ver arriba).»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio: "el registro de decisiones: DEC-0797",
  donde: "arquitectura/decisiones/registro/DEC-0797.json",
} as const;
const FUENTE_9 = {
  decidio:
    "según el catálogo: «Opción vacía de los desplegables de la ficha; el desplegable de la alícuota arranca ahí (dueño, 12/11/2026, pregunta 4). Distinto de ‹Elegí una opción› (`selector.elegir_una_opcion`).»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_10 = {
  decidio:
    'según el catálogo: «Lista vacía (búsqueda sin coincidencias): `productos.html` línea 569 (`<div class="vacio"><p>Sin resultados</p></div>`); decisión del dueño del 13/11/2026 (‹búsqueda inválida = lista vacía con ‹Sin resultados››, `decisiones-del-dueno-2026-11.md`).»',
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_DEL_SERVICIO = {
  decidio:
    "Padre, SUPUESTO pendiente de OK (DEC-CAT-104): el producto de tipo servicio en el alta.",
  donde: "arquitectura/decisiones/registro/DEC-CAT-104.json",
} as const;
const FUENTE_11 = {
  decidio:
    "según el catálogo: «Ocultar un producto (A15). Los cinco rótulos son T13 de `textos-nuevos-pendientes.md` (maqueta `productos.html:310-318`, `carta-real-especificacion.md` §10.6 punto 6), aprobados por el dueño el 15/11/2026 (`decisiones-del-dueno-2026-11.md`, DDD:165)…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_12 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Precios›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_13 = {
  decidio:
    "según el catálogo: «RESPUESTA-DUEÑO-2026-10-29: el botón que aplica los filtros se llama ‹Aplicar filtros› (y ‹Ver comprobantes› queda solo para la elección de sucursal), y la fecha que no existe en el calendario (por ejemplo 31 de febrero) se dice por campo.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_14 = {
  decidio: "según el catálogo: «CONTRATO: paginación ‹Página siguiente›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_15 = {
  decidio:
    'según el catálogo: «Rótulos de los filtros y de las columnas. CONTRATO-LISTADO, tabla de datos: ‹Período›, ‹Estado›, ‹Letra›, ‹Punto de venta› (ya está arriba: `rotulo_punto_de_venta`), ‹Búsqueda "Nombre o CUIT"› (el texto del campo de búsqueda), y la fila ‹Por fila: fecha,…»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;

export const FICHA_DE_LISTA_Y_ALTA_DE_PRODUCTOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/productos/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/productos/nuevo/page.tsx",
    "apps/web/ui/plantillas/catalogo/PantallaDeListaDeProductos.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeFiltrosDeProductos.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/ListaDeProductosOcultos.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeAltaDeProducto.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-productos.ts",
    "apps/web/ui/plantillas/catalogo/modelo-de-ocultos.ts",
    "apps/web/ui/plantillas/catalogo/filtros-de-productos.ts",
    "apps/web/ui/plantillas/catalogo/modelo-de-alta-de-producto.ts",
  ],
  rutas: ["/catalogo/productos", "/catalogo/productos/nuevo"],
  titulo: "catalogo.lista.titulo",
  acceso: "productos.ver",
  botones: [
    {
      id: "nuevo",
      texto: "catalogo.lista.nuevo",
      hace: { navega: "/catalogo/productos/nuevo" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "carga-rapida",
      texto: "catalogo.lista.carga_rapida",
      hace: { navega: "/catalogo/productos/carga-rapida" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "codigos",
      texto: "catalogo.codigos.titulo",
      hace: { navega: "/catalogo/productos/codigos" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ocultos",
      texto: "catalogo.ocultar.oculto",
      hace: { navega: "/catalogo/productos" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-mostrar-en-el-local",
      texto: "catalogo.ocultar.volver_a_mostrar",
      hace: { envia: "vidrieras.marcar_disponibilidad" },
      sinPermiso: "APAGADO",
    },
    {
      id: "volver-a-mostrar-en-la-empresa",
      texto: "catalogo.ocultar.volver_a_mostrar",
      hace: { envia: "vidrieras.ocultar_en_empresa" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "caja.estado.activo": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_1 },
    "catalogo.accion.guardar": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_2,
    },
    "catalogo.alicuota.0": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_3,
    },
    "catalogo.alicuota.10_5": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_3,
    },
    "catalogo.alicuota.21": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_3,
    },
    "catalogo.alicuota.27": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_3,
    },
    "catalogo.alicuota.2_5": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_3,
    },
    "catalogo.alicuota.5": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_3,
    },
    "catalogo.clase.descripcion.elaborado": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_4,
    },
    "catalogo.clase.descripcion.insumo": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_4,
    },
    "catalogo.clase.descripcion.materia_prima": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_4,
    },
    "catalogo.clase.descripcion.reventa": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_4,
    },
    "catalogo.clase.descripcion.vendible": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_4,
    },
    "catalogo.clase.elaborado": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_5 },
    "catalogo.clase.insumo": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_5 },
    "catalogo.clase.materia_prima": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_5,
    },
    "catalogo.clase.reventa": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_5 },
    "catalogo.clase.vendible": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_5 },
    "catalogo.codigos.titulo": {
      usos: ["catalogo/modelo-de-codigos-de-producto.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_6,
    },
    "catalogo.dato.alicuota_de_iva": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_7,
    },
    "catalogo.dato.codigo_de_barras": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_7,
    },
    "catalogo.dato.codigo_interno": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_7,
    },
    "catalogo.dato.nombre": { usos: ["catalogo/modelo-de-alta-de-producto.ts"], fuente: FUENTE_7 },
    "catalogo.dato.nombre_de_cocina": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_7,
    },
    "catalogo.dato.se_controla_el_stock": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_8,
    },
    "catalogo.dato.seccion": {
      usos: ["catalogo/modelo-de-ficha-de-producto.ts (el alta, sin el módulo de vidriera)"],
      fuente: {
        decidio:
          "el dueño, por delegación (filas 173 y 174): el orquestador aceptó el texto como SUPUESTO para su hoja (DEC-CAT-081)",
        donde:
          "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; arquitectura/decisiones/registro/DEC-CAT-081.json",
      },
    },
    "catalogo.dato.seccion_de_la_carta": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_7,
    },
    "catalogo.dato.sin_elegir": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_9,
    },
    "catalogo.dato.unidad": { usos: ["catalogo/modelo-de-alta-de-producto.ts"], fuente: FUENTE_7 },
    "catalogo.dato.es_un_servicio": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_DEL_SERVICIO,
    },
    "catalogo.alta.servicio_no_cambia": {
      usos: ["catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_DEL_SERVICIO,
    },
    "catalogo.estado.desactivado": {
      usos: ["catalogo/modelo-de-productos.ts", "catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_2,
    },
    "catalogo.estado.falta_completar": {
      usos: ["catalogo/modelo-de-productos.ts", "catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_2,
    },
    "catalogo.lista.buscar": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_2 },
    "catalogo.lista.carga_rapida": {
      usos: ["catalogo/modelo-de-carga-rapida.ts (se muestra en esta pantalla)"],
      fuente: FUENTE_2,
    },
    "catalogo.lista.nuevo": {
      usos: ["productos/nuevo/page.tsx", "catalogo/modelo-de-productos.ts"],
      fuente: FUENTE_2,
    },
    "catalogo.lista.que_es": {
      usos: ["catalogo/filtros-de-productos.ts", "catalogo/modelo-de-alta-de-producto.ts"],
      fuente: FUENTE_5,
    },
    "catalogo.lista.sin_resultados": {
      usos: ["catalogo/modelo-de-productos.ts", "catalogo/modelo-de-ocultos.ts"],
      fuente: FUENTE_10,
    },
    "catalogo.lista.titulo": { usos: ["productos/page.tsx"], fuente: FUENTE_2 },
    "catalogo.lista.todos": { usos: ["catalogo/filtros-de-productos.ts"], fuente: FUENTE_5 },
    "catalogo.ocultar.oculto": {
      usos: ["catalogo/modelo-de-productos.ts", "catalogo/modelo-de-ocultos.ts"],
      fuente: FUENTE_11,
    },
    "catalogo.ocultar.oculto_en_la_empresa": {
      usos: ["catalogo/modelo-de-productos.ts", "catalogo/modelo-de-ocultos.ts"],
      fuente: FUENTE_11,
    },
    "catalogo.ocultar.volver_a_mostrar": {
      usos: ["catalogo/modelo-de-ocultos.ts"],
      fuente: FUENTE_11,
    },
    "catalogo.precio.segun_medida": {
      usos: ["catalogo/modelo-de-productos.ts"],
      fuente: FUENTE_12,
    },
    "catalogo.precio.sin_precio": { usos: ["catalogo/modelo-de-productos.ts"], fuente: FUENTE_12 },
    "fiscal.pantalla.listado_aplicar": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_13,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["catalogo/modelo-de-productos.ts"],
      fuente: FUENTE_14,
    },
    "fiscal.pantalla.listado_rotulo_estado": {
      usos: ["catalogo/filtros-de-productos.ts"],
      fuente: FUENTE_15,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
