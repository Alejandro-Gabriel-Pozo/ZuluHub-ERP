import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LAS FICHAS DE LA LISTA DE CONFIGURACIÓN FISCAL Y DE DATOS FISCALES («Confirmar» no tiene apagado propio: lo decide el servidor) (DDD:174: toda pantalla tiene su ficha). Declaran lo que las pantallas YA ofrecen (no crean botones, textos,
 * acciones ni permisos) y las comprueba `ficha-de-configuracion-fiscal.test.ts`. Sin permiso de la acción de «acceso» la pantalla no se muestra (sale el genérico).
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const CATALOGO =
  "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (cabecera y comentario de cada clave) y Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md";
const fuente = (decidio: string, donde: string = CATALOGO) => ({ decidio, donde }) as const;

const CUESTIONARIOS = fuente("el dueño, 29/10/2026 (cuestionarios de Configuración fiscal)");
const CERTIFICADO = fuente("el dueño, 03/11/2026 (cuestionario «Certificado», D-90)");
const D_82 = fuente("el dueño, 03/11/2026 (D-82: rótulos y botones aprobados)");
const INGRESOS_BRUTOS = fuente("el dueño, 05/11/2026 (opción B del prototipo de Ingresos Brutos)");
const ROTULO_DE_INGRESOS_BRUTOS = fuente(
  "el dueño, 04/11/2026 (D-112)",
  "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts",
);

export const FICHA_DE_CONFIGURACION_FISCAL = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/page.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PantallaDeConfiguracionFiscal.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/lista-de-lo-que-falta.ts",
    "apps/web/ui/plantillas/configuracion-fiscal/MigasDeConfiguracion.tsx",
  ],
  rutas: ["/configuracion-fiscal"],
  titulo: "fiscal.pantalla.config_titulo",
  acceso: "datos_fiscales.editar",
  botones: [
    {
      id: "datos-fiscales",
      texto: "fiscal.pantalla.config_fila_datos_fiscales",
      hace: { navega: "/configuracion-fiscal/datos-fiscales" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "certificado",
      texto: "fiscal.pantalla.config_fila_certificado",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "puntos-de-venta",
      texto: "fiscal.pantalla.config_puntos_de_venta",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.config_cartel_falta_cargar": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_cartel_falta_crear_uno": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_cartel_ninguno_activo": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_cartel_pendiente": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_cartel_vencido": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_fila_certificado": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_fila_datos_fiscales": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_puntos_de_venta": {
      usos: ["lista-de-lo-que-falta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_subtitulo": { usos: ["page.tsx"], fuente: CUESTIONARIOS },
    "fiscal.pantalla.config_titulo": { usos: ["page.tsx"], fuente: CUESTIONARIOS },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;

export const FICHA_DE_DATOS_FISCALES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/datos-fiscales/page.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/FormularioDeDatosFiscales.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/modelo-de-datos-fiscales.ts",
  ],
  rutas: ["/configuracion-fiscal/datos-fiscales"],
  titulo: "fiscal.pantalla.config_fila_datos_fiscales",
  acceso: "datos_fiscales.editar",
  botones: [
    {
      id: "cancelar",
      texto: "fiscal.pantalla.config_pv_cancelar",
      hace: { navega: "/configuracion-fiscal" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-borrador",
      texto: "fiscal.pantalla.config_df_guardar_borrador",
      hace: { envia: "datos_fiscales.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "confirmar",
      texto: "fiscal.pantalla.config_df_que_rija",
      hace: { envia: "datos_fiscales.confirmar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.config_df_condicion_iva": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_df_cuit": {
      usos: ["modelo-de-datos-fiscales.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_df_domicilio_fiscal": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: D_82,
    },
    "fiscal.pantalla.config_df_guardar_borrador": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: D_82,
    },
    "fiscal.pantalla.config_df_iibb_no_contribuyente": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: INGRESOS_BRUTOS,
    },
    "fiscal.pantalla.config_df_iibb_numero": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: INGRESOS_BRUTOS,
    },
    "fiscal.pantalla.config_df_inicio_actividades": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_df_que_rija": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_df_razon_social": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_fila_datos_fiscales": {
      usos: ["datos-fiscales/page.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_calle": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_cancelar": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_codigo_postal": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_departamento": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_guardando": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_localidad": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_numero_de_calle": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_piso": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_provincia": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_titulo": { usos: ["datos-fiscales/page.tsx"], fuente: CUESTIONARIOS },
    "fiscal.pantalla.imprimir_ingresos_brutos": {
      usos: ["FormularioDeDatosFiscales.cliente.tsx"],
      fuente: ROTULO_DE_INGRESOS_BRUTOS,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
