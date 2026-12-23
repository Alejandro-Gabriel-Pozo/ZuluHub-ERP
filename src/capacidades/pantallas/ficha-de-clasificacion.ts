import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA CLASIFICACIÓN DE PRODUCTOS (departamentos y categorías; DDD:174). Declara lo que la pantalla YA ofrece: ver el árbol, crear, renombrar, mover, desactivar y reactivar.
 * La pantalla entera exige `productos.editar`: sin ese permiso no se muestra. La comprueba `ficha-de-clasificacion.test.ts`; la fuente de cada texto es la del catálogo.
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_1 = {
  decidio:
    'según el catálogo: «Lista vacía (búsqueda sin coincidencias): `productos.html` línea 569 (`<div class="vacio"><p>Sin resultados</p></div>`); decisión del dueño del 13/11/2026 (‹búsqueda inválida = lista vacía con ‹Sin resultados››, `decisiones-del-dueno-2026-11.md`).»',
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Lista y ficha›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    "según el catálogo: «Clasificación comercial (A14; maqueta aprobada `clasificacion.html`). FUENTE de los ocho textos: `decisiones-del-dueno-2026-11.md`, fila del 12/11/2026 ‹Maqueta de clasificación comercial aprobada› (línea 92: ‹Clasificación comercial›, ‹Departamento›,…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Nombre accesible (solo lector de pantalla, no se ve) de los niveles repetidos ‹Categoría›: ‹Categoría de Restaurante›. S14 de `clasificacion.html`…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Datos› (sin ‹Categoría›: ver arriba).»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio:
    "según el catálogo: «Opción vacía de los desplegables de la ficha; el desplegable de la alícuota arranca ahí (dueño, 12/11/2026, pregunta 4). Distinto de ‹Elegí una opción› (`selector.elegir_una_opcion`).»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Precios›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio:
    "según el catálogo: «Interfaz base (W2): lo que dicen los patrones de conexión, de envío y de sesión. La interfaz recibe estos textos ya resueltos; nacen acá para que cada pantalla no invente los suyos.»",
  donde: "src/capacidades/vocabulario/catalogo-nucleo.ts (comentario de la clave)",
} as const;
const FUENTE_9 = {
  decidio:
    "según el catálogo: «Carta pública (C-2): lo que lee el comensal. La interfaz recibe estos textos ya resueltos.»",
  donde: "src/capacidades/vocabulario/catalogo-carta-publica.ts (comentario de la clave)",
} as const;

export const FICHA_DE_CLASIFICACION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/clasificacion/page.tsx",
    "apps/web/ui/plantillas/catalogo/PantallaDeClasificacion.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/HojasDeClasificacion.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-clasificacion.ts",
  ],
  rutas: ["/catalogo/clasificacion"],
  titulo: "catalogo.clasificacion.titulo",
  acceso: "productos.editar",
  botones: [
    {
      id: "crear",
      texto: "catalogo.clasificacion.crear",
      hace: { navega: "/catalogo/clasificacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "renombrar",
      texto: "catalogo.clasificacion.renombrar",
      hace: { navega: "/catalogo/clasificacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "mover",
      texto: "catalogo.clasificacion.mover",
      hace: { navega: "/catalogo/clasificacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "desactivar",
      texto: "catalogo.accion.desactivar",
      hace: { envia: "productos.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reactivar",
      texto: "catalogo.accion.reactivar",
      hace: { envia: "productos.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/catalogo/clasificacion" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.cancelar": t(
      FUENTE_1,
      "catalogo/HojasDeClasificacion.cliente.tsx",
      "catalogo/modelo-de-clasificacion.ts",
    ),
    "catalogo.accion.desactivar": t(FUENTE_2, "catalogo/HojasDeClasificacion.cliente.tsx"),
    "catalogo.accion.guardar": t(
      FUENTE_2,
      "catalogo/HojasDeClasificacion.cliente.tsx",
      "catalogo/modelo-de-clasificacion.ts",
    ),
    "catalogo.accion.reactivar": t(FUENTE_2, "catalogo/HojasDeClasificacion.cliente.tsx"),
    "catalogo.clasificacion.cambiar": t(FUENTE_3, "catalogo/modelo-de-clasificacion.ts"),
    "catalogo.clasificacion.categoria": t(FUENTE_3, "catalogo/modelo-de-clasificacion.ts"),
    "catalogo.clasificacion.categoria_de": t(FUENTE_4, "catalogo/modelo-de-clasificacion.ts"),
    "catalogo.clasificacion.crear": t(
      FUENTE_3,
      "catalogo/HojasDeClasificacion.cliente.tsx",
      "catalogo/modelo-de-clasificacion.ts",
    ),
    "catalogo.clasificacion.departamento": t(FUENTE_3, "catalogo/modelo-de-clasificacion.ts"),
    "catalogo.clasificacion.mover": t(FUENTE_3, "catalogo/HojasDeClasificacion.cliente.tsx"),
    "catalogo.clasificacion.renombrar": t(
      FUENTE_3,
      "catalogo/HojasDeClasificacion.cliente.tsx",
      "catalogo/modelo-de-clasificacion.ts",
    ),
    "catalogo.clasificacion.titulo": t(
      FUENTE_3,
      "catalogo/clasificacion/page.tsx",
      "catalogo/modelo-de-clasificacion.ts",
    ),
    "catalogo.dato.nombre": t(FUENTE_5, "catalogo/HojasDeClasificacion.cliente.tsx"),
    "catalogo.dato.sin_elegir": t(FUENTE_6, "catalogo/modelo-de-clasificacion.ts"),
    "catalogo.estado.desactivado": t(FUENTE_2, "catalogo/modelo-de-clasificacion.ts"),
    "catalogo.precio.vigente_desde": t(FUENTE_7, "catalogo/modelo-de-clasificacion.ts"),
    "conexion.verificando": t(FUENTE_8, "catalogo/HojasDeClasificacion.cliente.tsx"),
    "vidriera.producto.cerrar": t(FUENTE_9, "catalogo/HojasDeClasificacion.cliente.tsx"),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
