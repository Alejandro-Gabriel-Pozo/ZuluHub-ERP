import type { FichaDeAcceso } from "./ficha-de-acceso";

/**
 * LA FICHA DE LA CARTA PÚBLICA Y DEL PORTAL PÚBLICO (DDD:174): la ve cualquiera sin sesión, por código QR o enlace; no hay acción de permiso y el servidor decide qué se publica.
 * Declara lo que las pantallas YA muestran; los textos salen del catálogo (la empresa puede redactarlos con su vocabulario) y los arma `experiencia/vidriera/textos.ts`. La comprueba
 * `ficha-de-carta-publica.test.ts`. Previene: un texto público sin fuente declarada o una ruta pública que se mueve sin que la ficha lo note.
 */

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_1 = {
  decidio:
    "según el catálogo: « Los textos nuevos de la pantalla ‹Portal› de la empresa (maqueta `portal-de-la-empresa.html`, claves `portal. `; las letras A y B, de `carta-libro.html`). En su archivo para que `catalogo.ts` no pase el tope de líneas…»",
  donde: "src/capacidades/vocabulario/textos-del-portal.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «El título de la PÁGINA del portal (`<title>`, og:title, twitter:title), con el nombre del sitio; lo visible (línea superior y h1) no cambia (DEC-CAT-055).»",
  donde: "src/capacidades/vocabulario/textos-del-portal.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    "según el catálogo: «Carta pública (C-2): lo que lee el comensal. La interfaz recibe estos textos ya resueltos.»",
  donde: "src/capacidades/vocabulario/catalogo-carta-publica.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «La guía de la carta (dueño, 02/12/2026): el enlace de la tarjeta lo aprobó la maqueta (‹Sí a las 4›, DEC-CAT-020); el título ‹Guía de la carta› y su subtítulo los pidió el dueño después, cuando la guía pasó a armarse con los grupos marcados (DEC-CAT-023).»",
  donde: "src/capacidades/vocabulario/catalogo-carta-publica.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio: "el registro de decisiones: DEC-CAT-003",
  donde: "arquitectura/decisiones/registro/DEC-CAT-003.json",
} as const;
const FUENTE_6 = {
  decidio: "el registro de decisiones: DEC-CAT-016",
  donde: "arquitectura/decisiones/registro/DEC-CAT-016.json",
} as const;
const FUENTE_7 = {
  decidio:
    "según el catálogo: «La línea corta de un plato con muchas opciones (dueño, 02/12/2026): ‹Con guarnición a elección›, ‹Con salsa a elección›. El grupo es dato de la carta.»",
  donde: "src/capacidades/vocabulario/catalogo-carta-publica.ts (comentario de la clave)",
} as const;

export const FICHA_DE_CARTA_PUBLICA = {
  archivos: [
    "apps/web/app/s/carta/[codigo]/[producto]/page.tsx",
    "apps/web/app/s/carta/[codigo]/page.tsx",
    "apps/web/app/s/carta/page.tsx",
    "apps/web/app/s/carta/portal/[codigo]/page.tsx",
    "apps/web/ui/plantillas/vidriera/LetraDeLaCarta.tsx",
    "apps/web/ui/plantillas/vidriera/PaginaDeProducto.tsx",
    "apps/web/ui/plantillas/vidriera/PlantillaDeVidriera.cliente.tsx",
    "apps/web/ui/plantillas/portal-publico/EnlaceAlPortal.tsx",
    "apps/web/ui/plantillas/portal-publico/PantallaDelPortalPublico.tsx",
    "apps/web/ui/plantillas/vidriera/ListaDeCartasDeLaRaiz.tsx",
    "apps/web/ui/plantillas/vidriera/Compartir.cliente.tsx",
    "apps/web/ui/plantillas/vidriera/DetalleDeProducto.tsx",
    "apps/web/ui/plantillas/vidriera/BuscarEnVidriera.tsx",
    "apps/web/ui/plantillas/vidriera/CabeceraDeLaCarta.tsx",
    "apps/web/ui/plantillas/vidriera/IdentidadDeLaCarta.tsx",
    "apps/web/ui/plantillas/vidriera/IndiceDeSecciones.tsx",
    "apps/web/ui/plantillas/vidriera/ListaDeVidriera.tsx",
    "apps/web/ui/plantillas/vidriera/PlantillaLibro.tsx",
    "apps/web/ui/plantillas/vidriera/TarjetaDeProducto.tsx",
    "apps/web/ui/plantillas/vidriera/EnlaceALaGuia.cliente.tsx",
    "apps/web/ui/plantillas/vidriera/FotoDeProducto.cliente.tsx",
    "apps/web/ui/plantillas/vidriera/LogoDeLaPlaca.cliente.tsx",
    "apps/web/ui/plantillas/vidriera/ItemDeVidriera.tsx",
    "apps/web/ui/plantillas/vidriera/FamiliaDelLibro.tsx",
    "apps/web/ui/plantillas/vidriera/ItemDelLibro.tsx",
    "apps/web/ui/plantillas/vidriera/GuiaDelLibro.tsx",
    "apps/web/ui/plantillas/vidriera/IndiceDelLibro.tsx",
    "apps/web/ui/plantillas/vidriera/PortadaDelLibro.tsx",
    "apps/web/ui/plantillas/vidriera/RegionDesplazable.ts",
    "apps/web/ui/plantillas/vidriera/RedesDelLibro.tsx",
    "apps/web/ui/plantillas/vidriera/useIndicadorDeHoja.ts",
    "apps/web/ui/plantillas/vidriera/LogoDeLaPortada.tsx",
    "apps/web/ui/plantillas/vidriera/IconosDeRedes.tsx",
    "src/capacidades/experiencia/vidriera/textos.ts",
    "apps/web/servidor/portal-publico.ts",
  ],
  rutas: ["/", "/[codigo]", "/[codigo]/[producto]", "/portal/[codigo]"],
  titulo: "portal.titulo_de_pagina",
  acceso: {
    paso: "público: sin sesión, por código QR o enlace; el servidor decide qué se publica",
  },
  botones: [
    { id: "ver-la-carta", texto: "portal.ver_la_carta", hace: { navega: "/[codigo]" } },
    { id: "limpiar-busqueda", texto: "vidriera.buscar.limpiar", hace: { navega: "/[codigo]" } },
    { id: "ver-precios", texto: "vidriera.producto.precios", hace: { navega: "/[codigo]" } },
    { id: "cerrar-producto", texto: "vidriera.producto.cerrar", hace: { navega: "/[codigo]" } },
    { id: "compartir", texto: "vidriera.producto.compartir", hace: { navega: "/[codigo]" } },
    { id: "volver", texto: "vidriera.producto.volver", hace: { navega: "/[codigo]" } },
    { id: "ver-toda-la-carta", texto: "vidriera.producto.ver_toda", hace: { navega: "/[codigo]" } },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "portal.linea_por_defecto": t(FUENTE_1, "servidor/portal-publico.ts"),
    "portal.titulo_de_pagina": t(FUENTE_2, "servidor/portal-publico.ts"),
    "portal.titulo_por_defecto": t(FUENTE_1, "servidor/portal-publico.ts"),
    "portal.ver_la_carta": t(FUENTE_1, "servidor/portal-publico.ts"),
    "portal.volver": t(FUENTE_1, "servidor/portal-publico.ts"),
    "vidriera.buscar.etiqueta": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.buscar.limpiar": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.buscar.resultados": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.buscar.sin_resultados": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.buscar.un_resultado": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.guia.enlace": t(FUENTE_4, "vidriera/textos.ts"),
    "vidriera.guia.subtitulo": t(FUENTE_4, "vidriera/textos.ts"),
    "vidriera.guia.titulo": t(FUENTE_4, "vidriera/textos.ts"),
    "vidriera.indice.ir": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.indice.titulo": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.libro.anterior": t(FUENTE_5, "vidriera/textos.ts"),
    "vidriera.libro.desliza": t(FUENTE_5, "vidriera/textos.ts"),
    "vidriera.libro.indice": t(FUENTE_5, "vidriera/textos.ts"),
    "vidriera.libro.menu": t(FUENTE_6, "vidriera/textos.ts"),
    "vidriera.libro.red_facebook": t(FUENTE_6, "vidriera/textos.ts"),
    "vidriera.libro.red_instagram": t(FUENTE_6, "vidriera/textos.ts"),
    "vidriera.libro.red_ubicacion": t(FUENTE_6, "vidriera/textos.ts"),
    "vidriera.libro.red_whatsapp": t(FUENTE_6, "vidriera/textos.ts"),
    "vidriera.libro.seccion_n_de_m": t(FUENTE_5, "vidriera/textos.ts"),
    "vidriera.libro.siguiente": t(FUENTE_5, "vidriera/textos.ts"),
    "vidriera.pie.iva": t(FUENTE_7, "vidriera/textos.ts"),
    "vidriera.producto.agotado": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.cerrar": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.compartir": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.con_a_eleccion": t(FUENTE_7, "vidriera/textos.ts"),
    "vidriera.producto.enlace_copiado": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.enlace_no_copiado": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.no_esta": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.precios": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.ver_toda": t(FUENTE_3, "vidriera/textos.ts"),
    "vidriera.producto.volver": t(FUENTE_3, "vidriera/textos.ts"),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeAcceso;
