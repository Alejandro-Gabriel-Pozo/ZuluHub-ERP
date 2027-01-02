import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «SITIO» (DDD:174; SUPUESTO, DEC-DOM-004): una ruta de la EMPRESA, `/catalogo/sitio`. Ver pide `vidrieras.ver`; guardar y publicar,
 * `vidrieras.administrar_portal` (sin él, todo apagado). La comprueba `test/web/ficha-del-sitio.test.ts`.
 */
const DEL_SITIO = {
  decidio: "SUPUESTO del orquestador con las precisiones de Diseño (DEC-DOM-004)",
  donde: "arquitectura/operaciones/sitio-de-la-empresa.md",
} as const;
const YA_APROBADO = {
  decidio: "textos ya aprobados de «Portal» y de guardar (DEC-CAT-008)",
  donde: "catálogo de textos: `portal.titulo` y `catalogo.accion.guardar`",
} as const;
const FORMULARIO = "FormularioDeSitio.cliente.tsx";
const PANTALLA = "PantallaDeSitio.tsx";

export const FICHA_DE_SITIO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/sitio/page.tsx",
    "apps/web/app/s/app/acciones-de-sitio.ts",
    "apps/web/servidor/sitio.ts",
    "apps/web/ui/plantillas/sitio/PantallaDeSitio.tsx",
    "apps/web/ui/plantillas/sitio/FormularioDeSitio.cliente.tsx",
    "apps/web/ui/plantillas/sitio/modelo-de-sitio.ts",
  ],
  rutas: ["/catalogo/sitio"],
  titulo: "sitio.titulo",
  acceso: "vidrieras.administrar_portal",
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "publicar",
      texto: "sitio.publicar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "despublicar",
      texto: "sitio.despublicar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "mostrar-alojamiento",
      texto: "sitio.mostrar_alojamiento",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "ocultar-alojamiento",
      texto: "sitio.ocultar_alojamiento",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "sitio.titulo": { usos: ["título de la pantalla y fila del menú"], fuente: DEL_SITIO },
    "sitio.campo.encabezado": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.campo.titulo_de_sucursales": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.campo.texto": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.contador": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "catalogo.error.sitio_texto_largo": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.no_sirve": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.no_se_puede_usar": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.no_puede_empezar": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.caracter_invisible": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.demasiado_largo": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.falta_espacio": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.sin_guardar": { usos: [PANTALLA], fuente: DEL_SITIO },
    "catalogo.error.sitio_pide_todas_las_sucursales": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.otro_guardo": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.otro_cambio": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.guardado_por_otro": { usos: [FORMULARIO], fuente: DEL_SITIO },
    "sitio.publicar": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.despublicar": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.publicado": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.no_publicado": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.direccion": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.sin_direccion": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.falta_titulo": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.mostrar_alojamiento": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.ocultar_alojamiento": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.sin_alojamiento": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.tarjetas": { usos: [PANTALLA], fuente: DEL_SITIO },
    "sitio.sin_tarjetas": { usos: [PANTALLA], fuente: DEL_SITIO },
    "portal.titulo": { usos: ["enlace a la pantalla de las tarjetas"], fuente: YA_APROBADO },
    "catalogo.accion.guardar": { usos: ["botón de guardar"], fuente: YA_APROBADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
