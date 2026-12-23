import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LAS SECCIONES DE LA CARTA (DDD:174: toda pantalla tiene su ficha). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-secciones-y-recetas.test.ts`. Los botones sin permiso salen apagados o no se ofrecen: es una ayuda, decide el servidor. Siguen sin aprobación del dueño los rótulos accesibles de las flechas, SUPUESTO (DEC-0433), y de volver, SUPUESTO (DEC-0434).
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const PRODUCTOS = {
  decidio: "el dueño, 09/11/2026 (maqueta de productos, tabla «Textos nuevos» y reutilizados)",
  donde:
    "Pedernal-docs, maqueta productos.html; comentarios de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const ALICUOTA_SIN_ELEGIR = {
  decidio: "el dueño, 12/11/2026 (pregunta 4: opción vacía de los desplegables)",
  donde: "comentario de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const SECCIONES = {
  decidio: "el dueño, 12/11/2026 (maqueta de secciones de la carta, tabla «Textos nuevos»)",
  donde: "Pedernal-docs, maqueta productos-secciones.html",
} as const;
const FLECHAS_SUPUESTO = {
  decidio:
    "SUPUESTO (DEC-0433), pendiente de aprobación del dueño: el nombre de la sección en el rótulo accesible de las flechas",
  donde: "arquitectura/decisiones y comentario de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const QUITAR_DELEGADO = {
  decidio: "el orquestador por delegación (filas 173 y 174; DEC-0522)",
  donde: "comentario de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const VOLVER_SUPUESTO = {
  decidio:
    "SUPUESTO (DEC-0434), pendiente de aprobación del dueño: nombre accesible del botón de volver",
  donde: "arquitectura/decisiones y comentario de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const NO_OFRECER = {
  decidio: "el dueño (DEC-CAT-043)",
  donde: "arquitectura/decisiones/registro/DEC-CAT-043.json",
} as const;
const PAGINACION = {
  decidio: "el dueño (contrato del listado de comprobantes: paginación)",
  donde: "Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md",
} as const;

export const FICHA_DE_SECCIONES_DE_CARTA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/secciones/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/secciones/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/secciones/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/secciones/[id]/nombre/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/secciones/[id]/agregar/page.tsx",
    "apps/web/ui/plantillas/catalogo/PantallaDeListaDeSecciones.tsx",
    "apps/web/ui/plantillas/catalogo/ListaDeSecciones.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/PantallaDeUnaSeccion.tsx",
    "apps/web/ui/plantillas/catalogo/ListaDeProductosDeSeccion.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeEstadoDeSeccion.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/FormularioDeSeccionDeCarta.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/PantallaDeAgregarProducto.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-secciones.ts",
  ],
  rutas: [
    "/catalogo/secciones",
    "/catalogo/secciones/nueva",
    "/catalogo/secciones/[id]",
    "/catalogo/secciones/[id]/nombre",
    "/catalogo/secciones/[id]/agregar",
  ],
  titulo: "catalogo.seccion.titulo",
  acceso: "productos.ver",
  botones: [
    {
      id: "nueva",
      texto: "catalogo.seccion.nueva",
      hace: { navega: "/catalogo/secciones/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "subir",
      texto: "catalogo.seccion.subir",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "bajar",
      texto: "catalogo.seccion.bajar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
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
      id: "agregar-producto",
      texto: "catalogo.seccion.agregar_producto",
      hace: { navega: "/catalogo/secciones/[id]/agregar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "quitar",
      texto: "catalogo.accion.quitar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "no-ofrecer",
      texto: "catalogo.carta.no_ofrecer",
      hace: { envia: "vidrieras.marcar_disponibilidad" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-ofrecer",
      texto: "catalogo.carta.volver_a_ofrecer",
      hace: { envia: "vidrieras.marcar_disponibilidad" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/catalogo/secciones" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.cancelar": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.accion.desactivar": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.accion.guardar": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.accion.quitar": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: SECCIONES },
    "catalogo.accion.reactivar": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.carta.no_ofrecer": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: NO_OFRECER },
    "catalogo.carta.no_se_ofrece": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: NO_OFRECER,
    },
    "catalogo.carta.volver_a_ofrecer": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: NO_OFRECER,
    },
    "catalogo.dato.nombre": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.dato.sin_elegir": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: ALICUOTA_SIN_ELEGIR,
    },
    "catalogo.estado.desactivado": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.estado.falta_completar": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.lista.buscar": { usos: ["catalogo/modelo-de-secciones.ts"], fuente: PRODUCTOS },
    "catalogo.seccion.agregar_producto": {
      usos: ["secciones/[id]/agregar/page.tsx", "catalogo/modelo-de-secciones.ts"],
      fuente: SECCIONES,
    },
    "catalogo.seccion.bajar": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: FLECHAS_SUPUESTO,
    },
    "catalogo.seccion.nueva": {
      usos: ["secciones/nueva/page.tsx", "catalogo/modelo-de-secciones.ts"],
      fuente: SECCIONES,
    },
    "catalogo.seccion.quitar_producto": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: QUITAR_DELEGADO,
    },
    "catalogo.seccion.subir": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: FLECHAS_SUPUESTO,
    },
    "catalogo.seccion.titulo": {
      usos: ["secciones/page.tsx", "secciones/[id]/page.tsx", "secciones/[id]/nombre/page.tsx"],
      fuente: SECCIONES,
    },
    "catalogo.seccion.volver_a_la_lista": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: VOLVER_SUPUESTO,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["catalogo/modelo-de-secciones.ts"],
      fuente: PAGINACION,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
