import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LAS FICHAS DEL CERTIFICADO DE ARCA Y DE PUNTOS DE VENTA («Activar facturación» tiene la suya) (DDD:174: toda pantalla tiene su ficha). Declaran lo que las pantallas YA ofrecen (no crean botones, textos,
 * acciones ni permisos) y las comprueba `ficha-de-configuracion-fiscal.test.ts`. Sin permiso de la acción de «acceso» la pantalla no se muestra (sale el genérico).
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const CATALOGO =
  "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (cabecera y comentario de cada clave) y Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md";
const fuente = (decidio: string, donde: string = CATALOGO) => ({ decidio, donde }) as const;

const CUESTIONARIOS = fuente("el dueño, 29/10/2026 (cuestionarios de Configuración fiscal)");
const CERTIFICADO = fuente("el dueño, 03/11/2026 (cuestionario «Certificado», D-90)");
const D_82 = fuente("el dueño, 03/11/2026 (D-82: rótulos y botones aprobados)");
const DEL_LISTADO = fuente(
  "el dueño, 29/10/2026 (rótulos del listado y del selector de sucursal)",
  "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts",
);
const TRAER_DESDE_ARCA = fuente(
  "el dueño, 15/12/2026 (maqueta v5; inventario aceptado por el orquestador, fila 173; DEC-FIS-050)",
);
const DEL_PROTOTIPO = fuente(
  "el prototipo de Puntos de venta que vio el dueño (pantalla 3); ningún cuestionario nombra este texto",
);
const SUPUESTO_NO_ACTIVO = fuente(
  "SUPUESTO (DEC-0049) del ingeniero, derivado de un texto que el dueño aprobó el 29/10/2026; el dueño no lo aprobó tal cual",
);

export const FICHA_DE_CERTIFICADO_DE_ARCA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/certificado-de-arca/page.tsx",
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/certificado-de-arca/[ambiente]/page.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PantallaDeCertificados.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/AsistenteDeCertificado.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PasoGenerarPedido.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PasoDelPedido.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PasoCargarCertificado.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/modelo-de-certificado.ts",
    "apps/web/ui/plantillas/configuracion-fiscal/DatosParaLeer.tsx",
  ],
  rutas: [
    "/configuracion-fiscal/certificado-de-arca",
    "/configuracion-fiscal/certificado-de-arca/[ambiente]",
  ],
  titulo: "fiscal.pantalla.config_fila_certificado",
  acceso: "certificados.gestionar",
  botones: [
    {
      id: "reemplazar",
      texto: "fiscal.pantalla.config_cert_reemplazar",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca/[ambiente]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "generar-pedido",
      texto: "fiscal.pantalla.config_cert_generar_pedido",
      hace: { envia: "certificados.gestionar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "copiar",
      texto: "fiscal.pantalla.config_cert_copiar",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca/[ambiente]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "descargar",
      texto: "fiscal.pantalla.config_cert_descargar",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca/[ambiente]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "siguiente",
      texto: "fiscal.pantalla.config_cert_siguiente",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca/[ambiente]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cargar",
      texto: "fiscal.pantalla.config_cert_cargar",
      hace: { envia: "certificados.gestionar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "fiscal.pantalla.config_pv_cancelar",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.config_cert_alias": {
      usos: ["PasoGenerarPedido.cliente.tsx", "modelo-de-certificado.ts"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_cargar": {
      usos: ["AsistenteDeCertificado.cliente.tsx", "PasoCargarCertificado.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_certificado": {
      usos: ["AsistenteDeCertificado.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_copiar": {
      usos: ["PasoDelPedido.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_cuit_titular": {
      usos: ["PasoGenerarPedido.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_descargar": {
      usos: ["PasoDelPedido.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_generar_pedido": {
      usos: ["AsistenteDeCertificado.cliente.tsx", "PasoGenerarPedido.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_organizacion": {
      usos: ["PasoGenerarPedido.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_pedido": {
      usos: ["AsistenteDeCertificado.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_reemplazar": {
      usos: ["AsistenteDeCertificado.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_siguiente": {
      usos: ["PasoDelPedido.cliente.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_titular": {
      usos: ["modelo-de-certificado.ts"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_cert_vence": {
      usos: ["modelo-de-certificado.ts"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_fila_certificado": {
      usos: ["certificado-de-arca/page.tsx", "certificado-de-arca/[ambiente]/page.tsx"],
      fuente: CERTIFICADO,
    },
    "fiscal.pantalla.config_pv_cancelar": {
      usos: ["PasoGenerarPedido.cliente.tsx", "PasoCargarCertificado.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_guardando": {
      usos: ["PasoGenerarPedido.cliente.tsx", "PasoCargarCertificado.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_produccion": {
      usos: ["modelo-de-certificado.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_pruebas": {
      usos: ["modelo-de-certificado.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_titulo": {
      usos: ["certificado-de-arca/page.tsx", "certificado-de-arca/[ambiente]/page.tsx"],
      fuente: CUESTIONARIOS,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;

export const FICHA_DE_PUNTOS_DE_VENTA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/puntos-de-venta/page.tsx",
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/puntos-de-venta/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/puntos-de-venta/nuevo/page.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PantallaDePuntosDeVenta.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/DetalleDelPuntoDeVenta.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/FormularioDePuntoDeVenta.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/modelo-de-puntos-de-venta.ts",
  ],
  rutas: [
    "/configuracion-fiscal/puntos-de-venta",
    "/configuracion-fiscal/puntos-de-venta/[id]",
    "/configuracion-fiscal/puntos-de-venta/nuevo",
  ],
  titulo: "fiscal.pantalla.config_puntos_de_venta",
  acceso: "puntos_de_venta.editar",
  botones: [
    {
      id: "nuevo",
      texto: "fiscal.pantalla.config_pv_agregar",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/nuevo" },
      sinPermiso: "APAGADO",
    },
    {
      id: "traer-desde-arca",
      texto: "fiscal.pantalla.config_pv_traer",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/traer-desde-arca" },
      sinPermiso: "APAGADO",
    },
    {
      id: "editar",
      texto: "fiscal.pantalla.config_pv_editar",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/[id]" },
      sinPermiso: "APAGADO",
    },
    {
      id: "activar",
      texto: "fiscal.pantalla.config_pv_activar",
      hace: { envia: "puntos_de_venta.activar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "desactivar",
      texto: "fiscal.pantalla.config_pv_desactivar",
      hace: { envia: "puntos_de_venta.desactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "pasar-a-produccion",
      texto: "fiscal.pantalla.config_pv_pasar_a_produccion",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/[id]/activar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-alta",
      texto: "fiscal.pantalla.config_pv_guardar",
      hace: { envia: "puntos_de_venta.crear" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-edicion",
      texto: "fiscal.pantalla.config_pv_guardar",
      hace: { envia: "puntos_de_venta.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cancelar",
      texto: "fiscal.pantalla.config_pv_cancelar",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.config_puntos_de_venta": {
      usos: [
        "puntos-de-venta/page.tsx",
        "puntos-de-venta/[id]/page.tsx",
        "puntos-de-venta/nuevo/page.tsx",
      ],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_activar": {
      usos: ["DetalleDelPuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_activo": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_agregar": {
      usos: ["puntos-de-venta/page.tsx", "puntos-de-venta/nuevo/page.tsx"],
      fuente: D_82,
    },
    "fiscal.pantalla.config_pv_aviso_pruebas": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_ayuda": {
      usos: ["puntos-de-venta/page.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_calle": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_campo_numero": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_cancelar": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_codigo_postal": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_departamento": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_desactivar": {
      usos: ["DetalleDelPuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_domicilio": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_editar": {
      usos: ["DetalleDelPuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_guardando": {
      usos: ["DetalleDelPuntoDeVenta.cliente.tsx", "FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_guardar": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_localidad": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_no_activo": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: SUPUESTO_NO_ACTIVO,
    },
    "fiscal.pantalla.config_pv_numero_de_calle": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_pasar_a_produccion": {
      usos: ["DetalleDelPuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_piso": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_produccion": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_provincia": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_pruebas": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_rotulo_ambiente": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_pv_titulo_con_numero": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: DEL_PROTOTIPO,
    },
    "fiscal.pantalla.config_pv_traer": {
      usos: ["puntos-de-venta/page.tsx"],
      fuente: TRAER_DESDE_ARCA,
    },
    "fiscal.pantalla.config_pv_vacio": {
      usos: ["puntos-de-venta/page.tsx"],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.config_titulo": {
      usos: [
        "puntos-de-venta/page.tsx",
        "puntos-de-venta/[id]/page.tsx",
        "puntos-de-venta/nuevo/page.tsx",
      ],
      fuente: CUESTIONARIOS,
    },
    "fiscal.pantalla.listado_rotulo_estado": {
      usos: ["modelo-de-puntos-de-venta.ts"],
      fuente: DEL_LISTADO,
    },
    "fiscal.pantalla.listado_rotulo_sucursal": {
      usos: ["FormularioDePuntoDeVenta.cliente.tsx"],
      fuente: DEL_LISTADO,
    },
    "fiscal.pantalla.listado_sucursal_cerrada": {
      usos: ["puntos-de-venta/[id]/page.tsx", "modelo-de-puntos-de-venta.ts"],
      fuente: DEL_LISTADO,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
