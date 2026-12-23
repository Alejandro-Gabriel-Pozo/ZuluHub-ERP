import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE PRODUCCIÓN (lista, orden nueva, ficha de la orden y cierre) (DDD:174: toda pantalla tiene su ficha). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-productos-y-produccion.test.ts`. La fuente de cada texto es la que dice el catálogo de textos, citada tal cual. Los botones sin permiso salen apagados o no se ofrecen:
 * es una ayuda, decide el servidor. Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const FUENTE_1 = {
  decidio:
    'según el catálogo: «Lista vacía (búsqueda sin coincidencias): `productos.html` línea 569 (`<div class="vacio"><p>Sin resultados</p></div>`); decisión del dueño del 13/11/2026 (‹búsqueda inválida = lista vacía con ‹Sin resultados››, `decisiones-del-dueno-2026-11.md`).»',
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «A13, tramo Opciones. Fuente de todo este bloque: la maqueta aprobada `Pedernal-docs/10-ux-ui/prototipos/productos.html`, tabla ‹Textos nuevos› (`:308`, aprobados por el dueño el 09/11/2026): fila ‹Opciones› (‹Variantes · Agregar variante · Es la medida ·…»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio: "según el catálogo: «produccion.html, fila ‹Orden› (acciones).»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Textos de la maqueta aprobada `produccion.html` (09/11/2026) que no tenían fila propia en ‹Textos aprobados›; aceptados por el orquestador por delegación del dueño (DDD filas 173 y 174, DEC-0555)…»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio: "según el catálogo: «produccion.html, fila ‹Cierre›.»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio:
    "según el catálogo: «Redacción cambiada por el dueño el 06/12/2026 (DEC-PRO-113): sin la unidad en la frase (el catálogo de unidades no tiene plural); la unidad va al lado del campo, en su símbolo.»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio:
    "según el catálogo: «PR-PRO-1 ‹Conciliar al reponer›: al abrir una tanda nueva se pregunta cuánto quedó de la anterior. Los 8 textos están ACEPTADOS: 1, 2, 3, 4, 7 y 8 por el orquestador (delegación fila 173, 05/12/2026…»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio: "según el catálogo: «produccion.html, fila ‹Estado de la orden›.»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_9 = {
  decidio: "según el catálogo: «produccion.html, fila ‹Faltante› (decisión 85).»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_10 = {
  decidio: "según el catálogo: «produccion.html, fila ‹Orden›.»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_11 = {
  decidio:
    "según el catálogo: «Aprobados por el dueño el 14/11/2026 (decisiones-del-dueno-2026-11.md, filas ‹Recetas, costos y producción› y ‹Textos y plan›, punto 2; `rendimiento.md` y `orden-de-produccion.md` #4).»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_12 = {
  decidio: "según el catálogo: «produccion.html ‹Textos aprobados›, fila ‹Lista y orden›.»",
  donde: "src/capacidades/vocabulario/catalogo-produccion.ts (comentario de la clave)",
} as const;
const FUENTE_13 = {
  decidio: "según el catálogo: «stock.html ‹Textos nuevos› (D125), fila ‹Movimientos›.»",
  donde: "src/capacidades/vocabulario/catalogo-stock.ts (comentario de la clave)",
} as const;
const FUENTE_14 = {
  decidio:
    "según el catálogo: «Carta pública (C-2): lo que lee el comensal. La interfaz recibe estos textos ya resueltos.»",
  donde: "src/capacidades/vocabulario/catalogo-carta-publica.ts (comentario de la clave)",
} as const;

export const FICHA_DE_PRODUCCION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/produccion/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/produccion/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/produccion/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/produccion/[id]/cerrar/page.tsx",
    "apps/web/ui/plantillas/produccion/PantallaDeListaDeOrdenes.tsx",
    "apps/web/ui/plantillas/produccion/FormularioDeNuevaOrden.cliente.tsx",
    "apps/web/ui/plantillas/produccion/PantallaDeLaOrden.tsx",
    "apps/web/ui/plantillas/produccion/FormularioDeCierreDeOrden.cliente.tsx",
    "apps/web/ui/plantillas/produccion/HojaDeMotivo.cliente.tsx",
    "apps/web/ui/plantillas/produccion/modelo-de-ordenes.ts",
    "apps/web/ui/plantillas/produccion/modelo-de-nueva-orden.ts",
    "apps/web/ui/plantillas/produccion/modelo-de-orden.ts",
    "apps/web/ui/plantillas/produccion/modelo-de-cierre-de-orden.ts",
    "apps/web/ui/plantillas/produccion/filtros-de-ordenes.ts",
  ],
  rutas: [
    "/catalogo/produccion",
    "/catalogo/produccion/nueva",
    "/catalogo/produccion/[id]",
    "/catalogo/produccion/[id]/cerrar",
  ],
  titulo: "produccion.pantalla.produccion",
  acceso: "transformaciones.ver",
  botones: [],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.cancelar": {
      usos: [
        "produccion/modelo-de-nueva-orden.ts",
        "produccion/modelo-de-orden.ts",
        "produccion/modelo-de-cierre-de-orden.ts",
      ],
      fuente: FUENTE_1,
    },
    "catalogo.lista.sin_resultados": {
      usos: ["produccion/modelo-de-ordenes.ts"],
      fuente: FUENTE_1,
    },
    "catalogo.opciones.producto": {
      usos: ["produccion/modelo-de-nueva-orden.ts"],
      fuente: FUENTE_2,
    },
    "produccion.accion.abrir_orden": {
      usos: ["produccion/modelo-de-nueva-orden.ts"],
      fuente: FUENTE_3,
    },
    "produccion.accion.anular_explicacion": {
      usos: ["produccion/modelo-de-orden.ts"],
      fuente: FUENTE_4,
    },
    "produccion.accion.anular_la_orden": {
      usos: ["produccion/modelo-de-orden.ts"],
      fuente: FUENTE_3,
    },
    "produccion.accion.cancelar_la_orden": {
      usos: ["produccion/modelo-de-orden.ts"],
      fuente: FUENTE_3,
    },
    "produccion.accion.cerrar_con_lo_real": {
      usos: ["produccion/[id]/cerrar/page.tsx", "produccion/modelo-de-orden.ts"],
      fuente: FUENTE_3,
    },
    "produccion.accion.cerrar_la_orden": {
      usos: ["produccion/modelo-de-cierre-de-orden.ts"],
      fuente: FUENTE_3,
    },
    "produccion.accion.sin_conexion": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_4 },
    "produccion.cierre.cantidad_obtenida": {
      usos: ["produccion/modelo-de-cierre-de-orden.ts"],
      fuente: FUENTE_5,
    },
    "produccion.cierre.costo_por_unidad": {
      usos: ["produccion/modelo-de-orden.ts"],
      fuente: FUENTE_5,
    },
    "produccion.cierre.esperado_obtenido": {
      usos: ["produccion/modelo-de-orden.ts"],
      fuente: FUENTE_4,
    },
    "produccion.cierre.lote": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_5 },
    "produccion.cierre.vence": {
      usos: [
        "produccion/modelo-de-nueva-orden.ts",
        "produccion/modelo-de-orden.ts",
        "produccion/modelo-de-cierre-de-orden.ts",
      ],
      fuente: FUENTE_5,
    },
    "produccion.conciliar.no_se": {
      usos: ["produccion/modelo-de-nueva-orden.ts"],
      fuente: FUENTE_6,
    },
    "produccion.conciliar.pregunta": {
      usos: ["produccion/modelo-de-nueva-orden.ts"],
      fuente: FUENTE_7,
    },
    "produccion.conciliar.saldo_teorico": {
      usos: ["produccion/modelo-de-nueva-orden.ts"],
      fuente: FUENTE_6,
    },
    "produccion.estado.abierta": { usos: ["produccion/modelo-de-ordenes.ts"], fuente: FUENTE_8 },
    "produccion.estado.anulada": { usos: ["produccion/modelo-de-ordenes.ts"], fuente: FUENTE_8 },
    "produccion.estado.cancelada": { usos: ["produccion/modelo-de-ordenes.ts"], fuente: FUENTE_8 },
    "produccion.estado.cerrada": { usos: ["produccion/modelo-de-ordenes.ts"], fuente: FUENTE_8 },
    "produccion.faltante.producir_igual": {
      usos: ["produccion/modelo-de-nueva-orden.ts", "produccion/modelo-de-cierre-de-orden.ts"],
      fuente: FUENTE_9,
    },
    "produccion.lista.abiertas": { usos: ["produccion/modelo-de-ordenes.ts"], fuente: FUENTE_4 },
    "produccion.lista.todas": { usos: ["produccion/modelo-de-ordenes.ts"], fuente: FUENTE_4 },
    "produccion.orden.anulada": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_4 },
    "produccion.orden.cantidad_a_producir": {
      usos: ["produccion/modelo-de-nueva-orden.ts"],
      fuente: FUENTE_10,
    },
    "produccion.orden.consume": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_10 },
    "produccion.orden.consumio": {
      usos: ["produccion/modelo-de-orden.ts", "produccion/modelo-de-cierre-de-orden.ts"],
      fuente: FUENTE_4,
    },
    "produccion.orden.receta_cambio": {
      usos: ["produccion/modelo-de-orden.ts"],
      fuente: FUENTE_11,
    },
    "produccion.pantalla.nueva_orden": {
      usos: ["produccion/nueva/page.tsx", "produccion/modelo-de-ordenes.ts"],
      fuente: FUENTE_12,
    },
    "produccion.pantalla.orden": {
      usos: ["produccion/modelo-de-ordenes.ts", "produccion/modelo-de-orden.ts"],
      fuente: FUENTE_12,
    },
    "produccion.pantalla.produccion": {
      usos: ["produccion/page.tsx", "produccion/[id]/page.tsx"],
      fuente: FUENTE_12,
    },
    "stock.accion.motivo": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_13 },
    "stock.accion.sin_costo": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_13 },
    "vidriera.producto.cerrar": { usos: ["produccion/modelo-de-orden.ts"], fuente: FUENTE_14 },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
