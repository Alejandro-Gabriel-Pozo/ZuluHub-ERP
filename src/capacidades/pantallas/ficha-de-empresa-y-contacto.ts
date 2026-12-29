import type { FichaDeAcceso } from "./ficha-de-acceso";
import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LAS FICHAS DE «ELEGIR EMPRESA» Y DEL CONTACTO DE LA SUCURSAL (DDD:174). Declaran lo que las pantallas YA ofrecen. El contacto se lee con `sucursales.ver` y se guarda con
 * `sucursales.editar`; elegir empresa es un paso del ingreso, sin acción de permiso. Las comprueba `ficha-de-empresa-y-contacto.test.ts`; la fuente de cada texto es la del catálogo.
 * Previene: una pantalla sin declarar quién la ve ni de dónde salen sus textos.
 */

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_DEL_CORTE = {
  decidio:
    "el dueño, 29/12/2026: un corte por sucursal, a las 04:00 en el hotel, desde la jornada siguiente (DEC-CAJ-172)",
  donde: "arquitectura/decisiones/registro/DEC-CAJ-172.json",
} as const;
const FUENTE_1 = {
  decidio: "según el catálogo: «Dueño, 2026-10-29, cuestionario de las 17:45Z, pregunta 3.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio: "SUPUESTO (DEC-0049), sin aprobación del dueño según el comentario del catálogo",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    "según el catálogo: «Contacto de la sucursal (D-98, alcance A de D-113). El contacto es de la sucursal, no fiscal: familia `sucursal.*`. Fuente de las cuatro claves: Dueño, 2026-11-04, D-113, Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Fuente: dueño, 13/11/2026, `decisiones-del-dueno-2026-11.md` línea 110: ‹Mostrador› es el grupo del área Ventas que contiene ‹Venta rápida›.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «Sesión y empresa (W5): ingreso, invitación, elegir empresa, shell y estados. La interfaz recibe estos textos ya resueltos; cada código de error público (`experiencia/respuesta.ts`) tiene el suyo.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;

export const FICHA_DE_CONTACTO_DE_LA_SUCURSAL = {
  archivos: [
    "apps/web/app/s/app/(operacion)/cuenta/contacto-de-la-sucursal/page.tsx",
    "apps/web/ui/plantillas/sesion/PantallaDeContactoDeLaSucursal.cliente.tsx",
  ],
  rutas: ["/cuenta/contacto-de-la-sucursal"],
  titulo: "sucursal.contacto_titulo",
  acceso: "sucursales.ver",
  botones: [
    {
      id: "guardar",
      texto: "fiscal.pantalla.config_pv_guardar",
      hace: { envia: "sucursales.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "fiscal.pantalla.config_pv_cancelar",
      hace: { navega: "/cuenta" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.config_pv_cancelar": t(
      FUENTE_1,
      "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx",
    ),
    "fiscal.pantalla.config_pv_guardando": t(
      FUENTE_2,
      "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx",
    ),
    "fiscal.pantalla.config_pv_guardar": t(
      FUENTE_1,
      "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx",
    ),
    "sucursal.contacto_titulo": t(FUENTE_3, "(operacion)/cuenta/contacto-de-la-sucursal/page.tsx"),
    "sucursal.correo": t(FUENTE_3, "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx"),
    "sucursal.telefono": t(FUENTE_3, "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx"),
    "sucursal.web": t(FUENTE_3, "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx"),
    "sucursal.hora_de_corte": t(
      FUENTE_DEL_CORTE,
      "sesion/PantallaDeContactoDeLaSucursal.cliente.tsx",
    ),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;

export const FICHA_DE_ELECCION_DE_EMPRESA = {
  archivos: [
    "apps/web/app/s/app/(entrada)/empresa/page.tsx",
    "apps/web/ui/plantillas/sesion/PantallaDeEleccionDeEmpresa.tsx",
    "apps/web/ui/plantillas/sesion/PantallaSinEmpresas.tsx",
    "apps/web/pantallas/errores.tsx",
  ],
  rutas: ["/empresa"],
  titulo: "empresa.elegir_titulo",
  acceso: { paso: "con sesión, antes de elegir empresa; sin sesión vuelve al ingreso" },
  botones: [
    { id: "entrar", texto: "empresa.entrar", hace: { ingreso: "entrar a la empresa" } },
    { id: "cerrar-sesion", texto: "cuenta.cerrar_sesion", hace: { ingreso: "cerrar sesión" } },
    { id: "reintentar", texto: "estado.reintentar", hace: { ingreso: "volver a cargar" } },
    {
      id: "cambiar-de-empresa",
      texto: "empresa.cambiar",
      hace: { ingreso: "volver a elegir empresa" },
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "cuenta.cerrando": t(FUENTE_4, "sesion/PantallaSinEmpresas.tsx"),
    "cuenta.cerrar_sesion": t(FUENTE_4, "sesion/PantallaSinEmpresas.tsx"),
    "empresa.cambiar": t(FUENTE_5, "pantallas/errores.tsx"),
    "empresa.elegir_detalle": t(FUENTE_5, "sesion/PantallaDeEleccionDeEmpresa.tsx"),
    "empresa.elegir_titulo": t(FUENTE_5, "sesion/PantallaDeEleccionDeEmpresa.tsx"),
    "empresa.entrando": t(FUENTE_5, "sesion/PantallaDeEleccionDeEmpresa.tsx"),
    "empresa.entrar": t(FUENTE_5, "sesion/PantallaDeEleccionDeEmpresa.tsx"),
    "empresa.sin_empresas": t(FUENTE_5, "sesion/PantallaSinEmpresas.tsx"),
    "empresa.sin_empresas_titulo": t(FUENTE_5, "sesion/PantallaSinEmpresas.tsx"),
    "estado.error_titulo": t(FUENTE_3, "pantallas/errores.tsx"),
    "estado.mantenimiento_detalle": t(FUENTE_3, "pantallas/errores.tsx"),
    "estado.mantenimiento_titulo": t(FUENTE_3, "pantallas/errores.tsx"),
    "estado.reintentar": t(FUENTE_3, "pantallas/errores.tsx"),
    "estado.sin_permiso_titulo": t(FUENTE_3, "pantallas/errores.tsx"),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeAcceso;
