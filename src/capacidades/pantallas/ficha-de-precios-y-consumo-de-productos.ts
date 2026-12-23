import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LOS PRECIOS DE UN PRODUCTO, COMUNES Y POR MEDIDA (DDD:174: toda pantalla tiene su ficha). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-productos-y-produccion.test.ts`. La fuente de cada texto es la que dice el catálogo de textos, citada tal cual. Los botones sin permiso salen apagados o no se ofrecen:
 * es una ayuda, decide el servidor. Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const FUENTE_1 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Lista y ficha›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «Aviso tras guardar la ficha de un producto o su precio (hallazgo H17 del informe de Usuario 0); aceptado por delegación (fila 173), DEC-CAT-037.»",
  donde: "src/capacidades/vocabulario/catalogo-nucleo.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Precios›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Secciones de la carta (A8, parte 1). Fuente: la maqueta APROBADA `Pedernal-docs/10-ux-ui/prototipos/productos-secciones.html` (aprobada por el dueño el 12/11/2026, `decisiones-del-dueno-2026-11.md` fila del 12/11 ‹Maquetas del recorrido mínimo›), tabla…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «A13, tramo Consumo (DEC-0529). Fuente: la maqueta `productos.html`, función `vConsumo` y tabla ‹Textos nuevos› (decisiones 138, 139 y 147, 09/11/2026): ‹Qué consume›, ‹Escala con la medida› y ‹Agregar insumo› son de Motor2…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;

export const FICHA_DE_PRECIOS_DE_UN_PRODUCTO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/productos/[id]/precios/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/productos/[id]/precios/medidas/page.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDePrecioDeProducto.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDePreciosPorMedida.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-precios-de-producto.ts",
    "apps/web/ui/plantillas/catalogo/modelo-de-precios-por-medida.ts",
  ],
  rutas: ["/catalogo/productos/[id]/precios", "/catalogo/productos/[id]/precios/medidas"],
  titulo: "catalogo.lista.titulo",
  acceso: "productos.ver",
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.cambiar_precio" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.guardar": {
      usos: [
        "catalogo/modelo-de-precios-de-producto.ts",
        "catalogo/modelo-de-precios-por-medida.ts",
      ],
      fuente: FUENTE_1,
    },
    "catalogo.ficha.guardada": { usos: ["productos/[id]/precios/page.tsx"], fuente: FUENTE_2 },
    "catalogo.lista.titulo": {
      usos: ["productos/[id]/precios/page.tsx", "productos/[id]/precios/medidas/page.tsx"],
      fuente: FUENTE_1,
    },
    "catalogo.precio.abierto": {
      usos: ["catalogo/modelo-de-precios-de-producto.ts"],
      fuente: FUENTE_3,
    },
    "catalogo.precio.historial": {
      usos: ["catalogo/modelo-de-precios-de-producto.ts"],
      fuente: FUENTE_3,
    },
    "catalogo.precio.importe": {
      usos: ["catalogo/modelo-de-precios-de-producto.ts"],
      fuente: FUENTE_3,
    },
    "catalogo.precio.segun_medida": {
      usos: ["catalogo/modelo-de-precios-de-producto.ts"],
      fuente: FUENTE_3,
    },
    "catalogo.precio.vigente_desde": {
      usos: ["catalogo/modelo-de-precios-de-producto.ts"],
      fuente: FUENTE_3,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;

export const FICHA_DE_CONSUMO_DE_UN_GRUPO_DE_OPCIONES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/productos/[id]/opciones/[grupoId]/consumo/page.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeConsumoDeUnGrupo.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-consumo.ts",
  ],
  rutas: ["/catalogo/productos/[id]/opciones/[grupoId]/consumo"],
  titulo: "catalogo.lista.titulo",
  acceso: "productos.ver",
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-insumo",
      texto: "catalogo.consumo.agregar_insumo",
      hace: { navega: "/catalogo/productos/[id]/opciones/[grupoId]/consumo" },
      sinPermiso: "APAGADO",
    },
    {
      id: "quitar",
      texto: "catalogo.accion.quitar",
      hace: { navega: "/catalogo/productos/[id]/opciones/[grupoId]/consumo" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.guardar": { usos: ["catalogo/modelo-de-consumo.ts"], fuente: FUENTE_1 },
    "catalogo.accion.quitar": { usos: ["catalogo/modelo-de-consumo.ts"], fuente: FUENTE_4 },
    "catalogo.consumo.agregar_insumo": {
      usos: ["catalogo/modelo-de-consumo.ts"],
      fuente: FUENTE_5,
    },
    "catalogo.consumo.cantidad": { usos: ["catalogo/modelo-de-consumo.ts"], fuente: FUENTE_5 },
    "catalogo.consumo.escala": { usos: ["catalogo/modelo-de-consumo.ts"], fuente: FUENTE_5 },
    "catalogo.consumo.insumo": { usos: ["catalogo/modelo-de-consumo.ts"], fuente: FUENTE_5 },
    "catalogo.consumo.que_consume": { usos: ["catalogo/modelo-de-consumo.ts"], fuente: FUENTE_5 },
    "catalogo.lista.titulo": {
      usos: ["productos/[id]/opciones/[grupoId]/consumo/page.tsx"],
      fuente: FUENTE_1,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
