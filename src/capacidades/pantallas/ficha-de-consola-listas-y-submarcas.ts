import type { FichaDeConsolaEscrita } from "./tipos-de-ficha-de-consola-escrita";

/**
 * LAS FICHAS DE «LISTAS» Y «SUBMARCAS» DE LA CONSOLA. Declaran lo que las pantallas YA hacen; no crean botones, textos, acciones ni permisos. Los textos no tienen clave en
 * el catálogo: se declaran escritos (`tipos-de-ficha-de-consola-escrita.ts`).
 */

const PANTALLAS = "apps/plataforma/pantallas";
const APP = "apps/plataforma/app";

export const FICHA_DE_LISTAS_DE_CONSOLA = {
  archivos: [
    `${APP}/listas/page.tsx`,
    `${APP}/listas/[lista]/page.tsx`,
    `${PANTALLAS}/lista-de-valores.cliente.tsx`,
  ],
  rutas: ["/listas", "/listas/[lista]"],
  acceso: ["listas.ver"],
  campos: ["nombre-de-valor-de-lista"],
  botones: [
    { texto: "Agregar valor", hace: { enLaPantalla: true } },
    { texto: "Guardar", hace: { envia: "listas.editar" } },
    { texto: "Editar nombre", hace: { enLaPantalla: true } },
    { texto: "Desactivar", hace: { envia: "listas.editar" } },
    { texto: "Reactivar", hace: { envia: "listas.editar" } },
    { texto: "Cancelar", hace: { enLaPantalla: true } },
    { texto: "Reintentar", hace: { enLaPantalla: true } },
    { texto: "Volver", hace: { navega: "/listas" } },
  ],
  textosSinClave: ["Listas", "Esta acción no está permitida"],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeConsolaEscrita;

export const FICHA_DE_SUBMARCAS_DE_CONSOLA = {
  archivos: [
    `${APP}/submarcas/page.tsx`,
    `${APP}/submarcas/[id]/page.tsx`,
    `${PANTALLAS}/tabla-de-submarcas.tsx`,
    `${PANTALLAS}/editor-de-submarca.cliente.tsx`,
    `${PANTALLAS}/campo-de-color.cliente.tsx`,
    `${PANTALLAS}/desplegables-de-aspecto.cliente.tsx`,
    `${PANTALLAS}/avisos-del-editor.tsx`,
    `${PANTALLAS}/ventana-de-confirmacion.cliente.tsx`,
  ],
  rutas: ["/submarcas", "/submarcas/[id]"],
  acceso: ["marcas.ver"],
  campos: [
    "nombre-visible-de-submarca",
    "color-de-submarca",
    "estilo-de-submarca",
    "superficie-de-submarca",
    "esquinas-de-submarca",
    "titulos-de-submarca",
    "ingreso-de-submarca",
    "vigencia-de-version-de-submarca",
    "motivo-de-version-de-submarca",
    "reemplazo-de-version-de-submarca-programada",
  ],
  botones: [
    { texto: "Editar", hace: { navega: "/submarcas/[id]" } },
    { texto: "Guardar borrador", hace: { envia: "marcas.editar_borrador" } },
    { texto: "Confirmar versión", hace: { envia: "marcas.confirmar_version" } },
    { texto: "Recargar", hace: { enLaPantalla: true } },
    { texto: "Reintentar", hace: { enLaPantalla: true } },
    { texto: "Cerrar", hace: { enLaPantalla: true } },
    { texto: "Cancelar", hace: { enLaPantalla: true } },
    { texto: "Volver a Submarcas", hace: { navega: "/submarcas" } },
  ],
  textosSinClave: [
    "Todavía no hay submarcas.",
    "No pudimos cargar las submarcas.",
    "No pudimos cargar la submarca.",
  ],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeConsolaEscrita;
