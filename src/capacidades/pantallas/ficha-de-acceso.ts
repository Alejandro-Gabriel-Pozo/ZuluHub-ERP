import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LAS PANTALLAS DE ACCESO: ingreso, invitación, elegir sucursal, inicio y la ruta que no existe (DDD:174). Declara lo que las pantallas YA ofrecen. Antes de tener sesión, y en
 * el inicio y la elección de sucursal, no hay acción de permiso: el acceso se describe por el paso. La comprueba `ficha-de-acceso.test.ts`. La fuente de cada texto es la del catálogo.
 * Previene: una pantalla de acceso sin declarar quién la ve ni de dónde salen sus textos.
 */
export type FichaDeAcceso = Omit<FichaDePantalla, "acceso" | "botones"> &
  Readonly<{
    acceso: Readonly<{ paso: string }>;
    botones: readonly Readonly<{
      id: string;
      texto: keyof FichaDePantalla["textos"];
      hace: Readonly<{ navega: string }> | Readonly<{ ingreso: string }>;
    }>[];
  }>;

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_1 = {
  decidio: "según el catálogo: «productos.html, ‹Textos nuevos›, fila ‹Lista y ficha›.»",
  donde: "src/capacidades/vocabulario/catalogo-catalogo.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «Interfaz base (W2): lo que dicen los patrones de conexión, de envío y de sesión. La interfaz recibe estos textos ya resueltos; nacen acá para que cada pantalla no invente los suyos.»",
  donde: "src/capacidades/vocabulario/catalogo-nucleo.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    "según el catálogo: «Contacto de la sucursal (D-98, alcance A de D-113). El contacto es de la sucursal, no fiscal: familia `sucursal.*`. Fuente de las cuatro claves: Dueño, 2026-11-04, D-113, Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Dueño, 2026-10-29, cuestionario B (21:11Z), pregunta 1: el pendiente de Inicio que lleva a la lista de Configuración fiscal.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (respuesta en la sesión web del carril web): el rótulo del selector de sucursal, la invitación a elegir cuando todavía no eligió (D-36), el botón de esa elección ‹Ver comprobantes› (el del prototipo, ‹Ver {{cantidad}}…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio:
    "según el catálogo: «Sesión y empresa (W5): ingreso, invitación, elegir empresa, shell y estados. La interfaz recibe estos textos ya resueltos; cada código de error público (`experiencia/respuesta.ts`) tiene el suyo.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio:
    "según el catálogo: «Fuente: dueño, 13/11/2026, `decisiones-del-dueno-2026-11.md` línea 110: ‹Mostrador› es el grupo del área Ventas que contiene ‹Venta rápida›.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio: "según el catálogo: «stock.html ‹Textos nuevos› (D125), fila ‹Pantallas›.»",
  donde: "src/capacidades/vocabulario/catalogo-stock.ts (comentario de la clave)",
} as const;
const FUENTE_9 = {
  decidio:
    "según el catálogo: «Fuente: Dueño, 2026-11-05: prototipo B de ‹Elegir sucursal al ingresar› (https://claude.ai/artifact/EjPJnzT6Ai6iZnXARXqqij), que trae el botón ‹Continuar› textual.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;

export const FICHA_DE_ACCESO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/page.tsx",
    "apps/web/app/s/app/(operacion)/sucursal/page.tsx",
    "apps/web/app/s/app/(entrada)/ingreso/page.tsx",
    "apps/web/app/s/app/(entrada)/invitacion/page.tsx",
    "apps/web/app/s/app/[...ruta]/page.tsx",
    "apps/web/ui/plantillas/sesion/PantallaDeInicio.tsx",
    "apps/web/ui/plantillas/sesion/PantallaDeIngreso.tsx",
    "apps/web/ui/plantillas/sesion/PantallaDeInvitacion.tsx",
    "apps/web/ui/plantillas/facturacion/EleccionDeSucursal.cliente.tsx",
    "apps/web/ui/patrones/AceptarInvitacion.cliente.tsx",
  ],
  rutas: ["/", "/sucursal", "/ingreso", "/invitacion", "/[...ruta]"],
  titulo: "inicio.titulo",
  acceso: {
    paso: "ingreso e invitación: antes de la sesión; inicio y sucursal: con sesión y empresa, sin permiso propio; una ruta que no existe responde «no encontrado»",
  },
  botones: [
    { id: "ingresar", texto: "ingreso.boton", hace: { ingreso: "Google" } },
    { id: "aceptar", texto: "invitacion.aceptar", hace: { ingreso: "aceptar la invitación" } },
    { id: "continuar", texto: "invitacion.continuar", hace: { navega: "/" } },
    { id: "reintentar", texto: "estado.reintentar", hace: { ingreso: "aceptar la invitación" } },
    {
      id: "elegir-sucursal",
      texto: "sucursal.continuar",
      hace: { ingreso: "guardar la sucursal elegida" },
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.ficha.precios": t(FUENTE_1, "apps/web/servidor/pendientes-de-puesta-en-marcha.ts"),
    "conexion.enviando": t(FUENTE_2, "plantillas/facturacion/modelo-del-listado.ts"),
    "conexion.no_se_puede_enviar": t(FUENTE_2, "patrones/AceptarInvitacion.cliente.tsx"),
    "conexion.verificando": t(FUENTE_2, "patrones/AceptarInvitacion.cliente.tsx"),
    "estado.reintentar": t(FUENTE_3, "patrones/AceptarInvitacion.cliente.tsx"),
    "fiscal.pantalla.config_pendiente_inicio": t(FUENTE_4, "apps/web/servidor/modulos.ts"),
    "fiscal.pantalla.listado_rotulo_sucursal": t(
      FUENTE_5,
      "plantillas/facturacion/modelo-del-listado.ts",
    ),
    "ingreso.boton": t(
      FUENTE_6,
      "plantillas/sesion/PantallaDeIngreso.tsx",
      "plantillas/sesion/PantallaDeInvitacion.tsx",
    ),
    "ingreso.detalle": t(FUENTE_6, "plantillas/sesion/PantallaDeIngreso.tsx"),
    "ingreso.enviando": t(
      FUENTE_6,
      "plantillas/sesion/PantallaDeIngreso.tsx",
      "plantillas/sesion/PantallaDeInvitacion.tsx",
    ),
    "ingreso.error.cancelado": t(FUENTE_6, "src/capacidades/experiencia/errores-de-ingreso.ts"),
    "ingreso.error.cuenta_no_valida": t(
      FUENTE_6,
      "src/capacidades/experiencia/errores-de-ingreso.ts",
    ),
    "ingreso.error.email_no_verificado": t(
      FUENTE_6,
      "src/capacidades/experiencia/errores-de-ingreso.ts",
    ),
    "ingreso.error.generico": t(FUENTE_6, "src/capacidades/experiencia/errores-de-ingreso.ts"),
    "ingreso.error.interrumpido": t(FUENTE_6, "src/capacidades/experiencia/errores-de-ingreso.ts"),
    "ingreso.titulo": t(FUENTE_6, "plantillas/sesion/PantallaDeIngreso.tsx"),
    "inicio.bienvenida": t(FUENTE_7, "plantillas/sesion/PantallaDeInicio.tsx"),
    "inicio.pendientes_titulo": t(FUENTE_7, "plantillas/sesion/PantallaDeInicio.tsx"),
    "inicio.pendientes_vacio": t(FUENTE_7, "plantillas/sesion/PantallaDeInicio.tsx"),
    "inicio.titulo": t(FUENTE_7, "(operacion)/page.tsx"),
    "invitacion.aceptada": t(FUENTE_6, "patrones/AceptarInvitacion.cliente.tsx"),
    "invitacion.aceptando": t(FUENTE_6, "patrones/AceptarInvitacion.cliente.tsx"),
    "invitacion.aceptar": t(FUENTE_6, "patrones/AceptarInvitacion.cliente.tsx"),
    "invitacion.continuar": t(FUENTE_6, "patrones/AceptarInvitacion.cliente.tsx"),
    "invitacion.detalle_con_sesion": t(FUENTE_6, "plantillas/sesion/PantallaDeInvitacion.tsx"),
    "invitacion.detalle_sin_sesion": t(FUENTE_6, "plantillas/sesion/PantallaDeInvitacion.tsx"),
    "invitacion.sin_enlace": t(FUENTE_6, "plantillas/sesion/PantallaDeInvitacion.tsx"),
    "invitacion.titulo": t(FUENTE_6, "plantillas/sesion/PantallaDeInvitacion.tsx"),
    "invitacion.ya_aceptada": t(FUENTE_6, "patrones/AceptarInvitacion.cliente.tsx"),
    "motivo.empresa.empresa_cancelada": t(FUENTE_6, "plantillas/sesion/textos-de-empresa.ts"),
    "motivo.empresa.empresa_en_alta": t(FUENTE_6, "plantillas/sesion/textos-de-empresa.ts"),
    "motivo.empresa.empresa_en_baja": t(FUENTE_6, "plantillas/sesion/textos-de-empresa.ts"),
    "motivo.empresa.empresa_suspendida": t(FUENTE_6, "plantillas/sesion/textos-de-empresa.ts"),
    "motivo.empresa.tenant_suspendido": t(FUENTE_6, "plantillas/sesion/textos-de-empresa.ts"),
    "stock.pantalla.depositos": t(FUENTE_8, "apps/web/servidor/pendientes-de-puesta-en-marcha.ts"),
    "sucursal.continuar": t(FUENTE_9, "plantillas/facturacion/modelo-del-listado.ts"),
    "sucursal.elegir": t(FUENTE_7, "(operacion)/sucursal/page.tsx"),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeAcceso;
