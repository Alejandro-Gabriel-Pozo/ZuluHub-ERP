import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LAS RECETAS (las versiones y su comparación tienen la suya) (DDD:174: toda pantalla tiene su ficha). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-secciones-y-recetas.test.ts`. Los botones sin permiso salen apagados o no se ofrecen: es una ayuda, decide el servidor. Los textos marcados SUPUESTO siguen sin aprobación del dueño.
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const PRODUCTOS = {
  decidio: "el dueño, 09/11/2026 (maqueta de productos, tabla «Textos nuevos» y reutilizados)",
  donde:
    "Pedernal-docs, maqueta productos.html; comentarios de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const SIN_RESULTADOS = {
  decidio: "el dueño, 13/11/2026 (búsqueda sin coincidencias: «Sin resultados»)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md y maqueta productos.html",
} as const;
const DECISION_69 = {
  decidio: "el dueño (descripciones de la decisión 69, en la tabla «Textos nuevos»)",
  donde: "Pedernal-docs, maqueta productos.html, fila «Clase, compra y alta rápida»",
} as const;
const ALICUOTA_SIN_ELEGIR = {
  decidio: "el dueño, 12/11/2026 (pregunta 4: opción vacía de los desplegables)",
  donde: "comentario de src/capacidades/vocabulario/catalogo-catalogo.ts",
} as const;
const SECCIONES = {
  decidio: "el dueño, 12/11/2026 (maqueta de secciones de la carta, tabla «Textos nuevos»)",
  donde: "Pedernal-docs, maqueta productos-secciones.html",
} as const;
const PAGINACION = {
  decidio: "el dueño (contrato del listado de comprobantes: paginación)",
  donde: "Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md",
} as const;
const AGREGAR_INGREDIENTE = {
  decidio: "el dueño, 15/11/2026 (fila 171; DEC-PRO-010)",
  donde:
    "Pedernal-docs, maqueta receta.html; comentario de src/capacidades/vocabulario/catalogo-produccion.ts",
} as const;
const RECETA_MAQUETA = {
  decidio: "el dueño (maqueta de la receta aprobada, textos por fila)",
  donde:
    "Pedernal-docs, maqueta receta.html; comentarios de src/capacidades/vocabulario/catalogo-produccion.ts",
} as const;
const GUARDAR_RECETA = {
  decidio: "el dueño, 14 y 15/11/2026 (costo antes y ahora, diferencia y volver a editar)",
  donde: "Pedernal-docs, recetas-pantalla.md §5",
} as const;
const RECETA_PROPIA = {
  decidio:
    "el dueño, 09/11/2026, y el orquestador por delegación (fila 173) para «Volver a la central» (DEC-PRO-006)",
  donde: "Pedernal-docs, maqueta receta.html y arquitectura/decisiones/registro/DEC-PRO-006.json",
} as const;
const VER_RECETA = {
  decidio: "el dueño, 13 a 15/11/2026 (textos de ver la receta)",
  donde: "Pedernal-docs, recetas-pantalla.md §5",
} as const;
const ELECCIONES = {
  decidio: "el dueño (DEC-PRO-114)",
  donde: "arquitectura/decisiones/registro/DEC-PRO-114.json",
} as const;
const PRECIO_SIN_IVA = {
  decidio: "el dueño, 02/12/2026 («Aprobado las tres»; DEC-PRO-009)",
  donde: "arquitectura/decisiones/registro/DEC-PRO-009.json",
} as const;
const NUEVA_RECETA = {
  decidio:
    "el orquestador por delegación (fila 173; DEC-1068), sobre el patrón que decidió el dueño el 15/11/2026",
  donde: "comentario de src/capacidades/vocabulario/catalogo-produccion.ts",
} as const;
const SIN_COSTO = {
  decidio: "el dueño (maqueta de stock, decisión 125)",
  donde: "Pedernal-docs, maqueta stock.html, fila «Movimientos»",
} as const;
const CARTA_PUBLICA = {
  decidio: "el dueño (textos de la carta pública, reutilizado)",
  donde: "src/capacidades/vocabulario/catalogo-carta-publica.ts; Pedernal-docs, carta pública",
} as const;

export const FICHA_DE_RECETAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/recetas/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/recetas/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/recetas/[productoId]/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/recetas/[productoId]/editar/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/recetas/[productoId]/cocina/page.tsx",
    "apps/web/ui/plantillas/recetas/PantallaDeListaDeRecetas.tsx",
    "apps/web/ui/plantillas/recetas/PantallaDeUnaReceta.tsx",
    "apps/web/ui/plantillas/recetas/PantallaDeFichaDeCocina.tsx",
    "apps/web/ui/plantillas/recetas/FormularioDeReceta.cliente.tsx",
    "apps/web/ui/plantillas/recetas/HojaDeElegirEnLaReceta.cliente.tsx",
    "apps/web/ui/plantillas/recetas/modelo-de-recetas.ts",
    "apps/web/ui/plantillas/recetas/modelo-de-receta.ts",
    "apps/web/ui/plantillas/recetas/modelo-de-formulario-de-receta.ts",
    "apps/web/ui/plantillas/recetas/modelo-de-elecciones-de-la-receta.ts",
    "apps/web/ui/plantillas/recetas/filtros-de-recetas.ts",
  ],
  rutas: [
    "/catalogo/recetas",
    "/catalogo/recetas/nueva",
    "/catalogo/recetas/[productoId]",
    "/catalogo/recetas/[productoId]/editar",
    "/catalogo/recetas/[productoId]/cocina",
  ],
  titulo: "receta.pantalla.recetas",
  acceso: "stock.ver",
  botones: [
    {
      id: "nueva",
      texto: "receta.lista.nueva_receta",
      hace: { navega: "/catalogo/recetas/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "receta.edicion.editar",
      hace: { navega: "/catalogo/recetas/[productoId]/editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-la-central",
      texto: "receta.edicion.volver_a_la_central",
      hace: { envia: "composiciones.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-ingrediente",
      texto: "receta.edicion.agregar_ingrediente",
      hace: { navega: "/catalogo/recetas/[productoId]/editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar-ingrediente",
      texto: "catalogo.accion.quitar",
      hace: { navega: "/catalogo/recetas/[productoId]/editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "composiciones.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-como-version",
      texto: "receta.edicion.guardar_como_version",
      hace: { envia: "composiciones.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-como-receta-propia",
      texto: "receta.edicion.guardar_como_receta_propia",
      hace: { envia: "composiciones.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-editar",
      texto: "receta.edicion.volver_a_editar",
      hace: { navega: "/catalogo/recetas/[productoId]/editar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.cancelar": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.accion.guardar": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.accion.quitar": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: SECCIONES,
    },
    "catalogo.dato.nombre": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.dato.sin_elegir": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: ALICUOTA_SIN_ELEGIR,
    },
    "catalogo.dato.unidad": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.lista.buscar": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.lista.nuevo": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.lista.que_es": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: DECISION_69,
    },
    "catalogo.lista.sin_resultados": {
      usos: ["recetas/modelo-de-recetas.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: SIN_RESULTADOS,
    },
    "catalogo.opciones.obligatorio": {
      usos: ["recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.opciones.producto": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: PRODUCTOS,
    },
    "catalogo.opciones.varias": {
      usos: ["recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: PRODUCTOS,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["recetas/modelo-de-recetas.ts"],
      fuente: PAGINACION,
    },
    "receta.edicion.agregar_ingrediente": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: AGREGAR_INGREDIENTE,
    },
    "receta.edicion.comparar": { usos: ["recetas/modelo-de-receta.ts"], fuente: RECETA_MAQUETA },
    "receta.edicion.costo_ahora": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: GUARDAR_RECETA,
    },
    "receta.edicion.costo_antes": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: GUARDAR_RECETA,
    },
    "receta.edicion.diferencia": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: GUARDAR_RECETA,
    },
    "receta.edicion.editar": { usos: ["recetas/modelo-de-receta.ts"], fuente: RECETA_MAQUETA },
    "receta.edicion.guardar_como_receta_propia": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: RECETA_PROPIA,
    },
    "receta.edicion.guardar_como_version": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.edicion.sin_control_de_stock": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: AGREGAR_INGREDIENTE,
    },
    "receta.edicion.versiones": { usos: ["recetas/modelo-de-receta.ts"], fuente: RECETA_MAQUETA },
    "receta.edicion.volver_a_editar": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: GUARDAR_RECETA,
    },
    "receta.edicion.volver_a_la_central": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: RECETA_PROPIA,
    },
    "receta.ficha.bruto": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.costo": {
      usos: ["recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.costo_de_la_comida": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: VER_RECETA,
    },
    "receta.ficha.food_cost": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.ingredientes": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.la_central_cambio": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: RECETA_PROPIA,
    },
    "receta.ficha.margen": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.merma": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.neto": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: VER_RECETA,
    },
    "receta.ficha.pasos": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: VER_RECETA,
    },
    "receta.ficha.plato_con_la_opcion": {
      usos: ["recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: ELECCIONES,
    },
    "receta.ficha.precio_sin_iva": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: PRECIO_SIN_IVA,
    },
    "receta.ficha.receta_de_la_central": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: RECETA_PROPIA,
    },
    "receta.ficha.receta_propia_de_esta_sucursal": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: RECETA_PROPIA,
    },
    "receta.ficha.rinde": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-formulario-de-receta.ts"],
      fuente: VER_RECETA,
    },
    "receta.ficha.se_cobra_de_mas": {
      usos: ["recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: ELECCIONES,
    },
    "receta.ficha.segun_lo_que_elija_el_cliente": {
      usos: ["recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.ficha.sin_dato": {
      usos: ["recetas/modelo-de-receta.ts", "recetas/modelo-de-elecciones-de-la-receta.ts"],
      fuente: PRECIO_SIN_IVA,
    },
    "receta.ficha.version": { usos: ["recetas/modelo-de-receta.ts"], fuente: RECETA_MAQUETA },
    "receta.ficha.vigente": { usos: ["recetas/modelo-de-receta.ts"], fuente: RECETA_MAQUETA },
    "receta.ficha_de_cocina.titulo": {
      usos: ["recetas/[productoId]/cocina/page.tsx", "recetas/modelo-de-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.lista.nueva_receta": {
      usos: [
        "recetas/nueva/page.tsx",
        "recetas/modelo-de-recetas.ts",
        "recetas/modelo-de-receta.ts",
        "recetas/modelo-de-formulario-de-receta.ts",
      ],
      fuente: NUEVA_RECETA,
    },
    "receta.lista.producto_sin_receta": {
      usos: ["recetas/modelo-de-receta.ts"],
      fuente: RECETA_MAQUETA,
    },
    "receta.lista.sin_receta": { usos: ["recetas/modelo-de-recetas.ts"], fuente: RECETA_MAQUETA },
    "receta.lista.todas": { usos: ["recetas/modelo-de-recetas.ts"], fuente: VER_RECETA },
    "receta.pantalla.recetas": {
      usos: [
        "recetas/page.tsx",
        "recetas/[productoId]/page.tsx",
        "recetas/[productoId]/editar/page.tsx",
      ],
      fuente: RECETA_MAQUETA,
    },
    "stock.accion.sin_costo": {
      usos: [
        "recetas/modelo-de-recetas.ts",
        "recetas/modelo-de-receta.ts",
        "recetas/modelo-de-formulario-de-receta.ts",
        "recetas/modelo-de-elecciones-de-la-receta.ts",
      ],
      fuente: SIN_COSTO,
    },
    "vidriera.producto.cerrar": {
      usos: ["recetas/modelo-de-formulario-de-receta.ts"],
      fuente: CARTA_PUBLICA,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
