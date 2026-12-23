import type { FichaDeConsolaEscrita } from "./tipos-de-ficha-de-consola-escrita";

/**
 * LAS FICHAS DE «EMPRESAS» (lista, alta y plan de una empresa) Y DEL INGRESO A LA CONSOLA. Declaran lo que las pantallas YA hacen; no crean botones, textos, acciones ni permisos.
 * El «Arrepentimiento» del plan tiene su ficha. Los textos no tienen clave en el catálogo: se declaran escritos (`tipos-de-ficha-de-consola-escrita.ts`).
 */

const PANTALLAS = "apps/plataforma/pantallas";
const APP = "apps/plataforma/app";

export const FICHA_DE_EMPRESAS_DE_CONSOLA = {
  archivos: [
    `${APP}/page.tsx`,
    `${APP}/empresas/page.tsx`,
    `${APP}/empresas/nueva/page.tsx`,
    `${PANTALLAS}/filtros-de-empresas.cliente.tsx`,
    `${PANTALLAS}/tabla-de-empresas.tsx`,
    `${PANTALLAS}/formulario-de-alta.cliente.tsx`,
    `${PANTALLAS}/ventana-de-codigo.cliente.tsx`,
  ],
  rutas: ["/", "/empresas", "/empresas/nueva"],
  acceso: ["empresas.ver"],
  campos: [
    "filtro-de-estado-de-empresas",
    "filtro-de-submarca-de-empresas",
    "filtro-de-plan-de-empresas",
    "busqueda-de-empresas",
    "razon-social-del-alta",
    "cuit-del-alta",
    "submarca-del-alta",
    "plan-del-alta",
    "correo-del-primer-gerente",
    "zona-horaria-del-alta",
    "codigo-de-la-aplicacion",
    "codigo-de-recuperacion",
  ],
  botones: [
    { texto: "+ Nueva empresa", hace: { navega: "/empresas/nueva" } },
    { texto: "Filtrar", hace: { navega: "/empresas" } },
    { texto: "Plan", hace: { navega: "/empresas/[id]/plan" } },
    { texto: "Dar de alta", hace: { envia: "empresas.alta" } },
    { texto: "Reintentar", hace: { enLaPantalla: true } },
    { texto: "Confirmar", hace: { enLaPantalla: true } },
    { texto: "Cancelar", hace: { enLaPantalla: true } },
  ],
  textosSinClave: [
    "Nueva empresa",
    "No pudimos cargar las empresas.",
    "No pudimos cargar el formulario.",
  ],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeConsolaEscrita;

export const FICHA_DE_PLAN_DE_UNA_EMPRESA_DE_CONSOLA = {
  archivos: [
    `${APP}/empresas/[id]/plan/page.tsx`,
    `${PANTALLAS}/panel-de-plan.cliente.tsx`,
    `${PANTALLAS}/cambio-de-plan.cliente.tsx`,
    `${PANTALLAS}/casilla-de-programada.cliente.tsx`,
    `${PANTALLAS}/cambio-de-modulo.cliente.tsx`,
  ],
  rutas: ["/empresas/[id]/plan"],
  acceso: ["empresas.ver", "planes.ver"],
  campos: [
    "plan-del-cambio",
    "vigencia-del-cambio-de-plan",
    "motivo-del-cambio-de-plan",
    "reemplazo-de-cambio-de-plan-programado",
  ],
  botones: [
    { texto: "Cambiar de plan…", hace: { enLaPantalla: true } },
    { texto: "Guardar cambio de plan", hace: { envia: "planes.asignar" } },
    { texto: "Recargar", hace: { enLaPantalla: true } },
    { texto: "Reintentar", hace: { enLaPantalla: true } },
    { texto: "Cerrar", hace: { enLaPantalla: true } },
    { texto: "Cancelar", hace: { enLaPantalla: true } },
    { texto: "Volver a Empresas", hace: { navega: "/empresas" } },
  ],
  textosSinClave: ["Plan de la empresa", "No pudimos cargar el plan de la empresa."],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeConsolaEscrita;

export const FICHA_DE_INGRESO_A_LA_CONSOLA = {
  archivos: [`${APP}/ingreso/page.tsx`, `${PANTALLAS}/ingreso.cliente.tsx`],
  rutas: ["/ingreso"],
  acceso: {
    paso: "sin sesión: cualquiera ve la pantalla; el servidor solo deja pasar correos permitidos",
  },
  campos: [],
  botones: [{ texto: "Ingresar con Google", hace: { ingreso: "/api/auth/sign-in/social" } }],
  textosSinClave: ["Consola de plataforma", "Ingresá con tu cuenta de Google de la empresa."],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeConsolaEscrita;

export const FICHA_DE_SEGUNDO_FACTOR_DE_CONSOLA = {
  archivos: [
    `${APP}/ingreso/alta/page.tsx`,
    `${APP}/ingreso/codigo/page.tsx`,
    `${PANTALLAS}/alta-segundo-factor.cliente.tsx`,
    `${PANTALLAS}/verificar-codigo.cliente.tsx`,
  ],
  rutas: ["/ingreso/alta", "/ingreso/codigo"],
  acceso: { paso: "después de Google: sin segundo factor (alta) o con él pendiente (código)" },
  campos: [
    "codigo-de-la-aplicacion",
    "codigo-de-recuperacion",
    "confirmacion-de-codigos-guardados",
  ],
  botones: [
    { texto: "Configurar el segundo factor", hace: { ingreso: "/api/auth/two-factor/enable" } },
    { texto: "Confirmar y entrar", hace: { ingreso: "/api/auth/two-factor/verify-totp" } },
    { texto: "Verificar", hace: { ingreso: "/api/auth/two-factor/verify-totp" } },
    { texto: "Usar un código de recuperación", hace: { enLaPantalla: true } },
    { texto: "Usar la aplicación", hace: { enLaPantalla: true } },
  ],
  textosSinClave: ["Configurá el segundo factor", "Verificá tu identidad"],
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeConsolaEscrita;
