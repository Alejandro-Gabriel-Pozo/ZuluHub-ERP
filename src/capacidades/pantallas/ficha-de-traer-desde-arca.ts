import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «TRAER DESDE ARCA» DE CONFIGURACIÓN FISCAL (DEC-FIS-050; DDD:174: toda pantalla tiene su ficha). Declara lo que la pantalla ofrece:
 * ruta y archivos, el acceso, los botones con la acción de permiso que cada uno envía, los estados y cada texto con SU uso y SU fuente. Misma forma que
 * `ficha-de-mesas.ts` y la comprueba `ficha-de-traer-desde-arca.test.ts`. No crea acciones ni permisos: declara los que ya existen (módulo `administracion`).
 * Se llega desde el botón «Traer desde ARCA» de Puntos de venta (junto a «Nuevo punto de venta», con su mismo permiso). Lista, solo lectura, los puntos de venta
 * de ARCA (CAE, sin baja ni bloqueo) que el emisor no tiene en Pedernal; «Agregar» es el alta existente con el número de ARCA, en pruebas y sin domicilio.
 * Qué se ve sin el permiso: «Traer desde ARCA» sale apagado en la lista y «Agregar» también. Todo rechazo sin texto propio sale con el genérico.
 * Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 */

const MAQUETA_APROBADA = {
  decidio:
    "el dueño, 15/12/2026 («Bien, está bien» sobre la maqueta v5 «Activar facturación», vía el orquestador; DEC-FIS-050); por delegación (fila 173) el orquestador aceptó el inventario de textos el 15/12/2026",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Activar facturación» v5 (claude.ai/artifact/F8x6fZM4myRuycZKhYiM6X, tabla «Inventario de textos») y arquitectura/decisiones/registro/DEC-FIS-050.json",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño (textos de Configuración fiscal y de los errores de ARCA, DEC-0741, ya en el catálogo; «Activar facturación», DEC-FIS-049), reutilizados tal cual por el inventario aceptado el 15/12/2026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 305, DEC-0741) y catalogo-fiscal-configuracion.ts / catalogo-fiscal.ts",
} as const;
const USO_DE_LA_PANTALLA = "TraerDesdeArca.cliente.tsx";
const USO_DEL_MODELO = "modelo-de-traer-desde-arca.ts";

export const FICHA_DE_TRAER_DESDE_ARCA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/puntos-de-venta/traer-desde-arca/page.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/TraerDesdeArca.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/modelo-de-traer-desde-arca.ts",
  ],
  rutas: ["/configuracion-fiscal/puntos-de-venta/traer-desde-arca"],
  titulo: "fiscal.pantalla.config_pv_traer",
  acceso: "puntos_de_venta.crear",
  botones: [
    {
      id: "agregar",
      texto: "fiscal.pantalla.config_pv_traer_agregar",
      hace: { envia: "puntos_de_venta.crear" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cargar-certificado",
      texto: "fiscal.pantalla.config_cert_cargar",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "revisar",
      texto: "fiscal.pantalla.activar_revisar",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/traer-desde-arca" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.config_pv_traer": {
      usos: ["título de la pantalla y de la pestaña", "botón en Puntos de venta"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.config_pv_traer_agregar": {
      usos: [USO_DE_LA_PANTALLA + " (botón de cada punto de venta de ARCA)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.config_pv_traer_vacio": {
      usos: [USO_DEL_MODELO + " (cuando ARCA no tiene otros puntos de venta)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.config_pv_traer_ya_estan": {
      usos: [USO_DEL_MODELO + " (pie: los que ya están en Pedernal, solo si hay alguno)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.config_pv_traer_queda_en_pruebas": {
      usos: [USO_DEL_MODELO + " (pie: el alta nace en pruebas y sin domicilio)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_pv_disponibles": {
      usos: [USO_DEL_MODELO + " (encabezado de la lista)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.activar_aviso_en_linea": {
      usos: [
        USO_DEL_MODELO +
          " (cuando no hay nada para traer; es una inferencia, por eso «lo más probable»)",
      ],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.activar_revisar": {
      usos: [USO_DE_LA_PANTALLA + " (cuando no se pudo preguntar a ARCA)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cert_cargar": {
      usos: [USO_DE_LA_PANTALLA + " (cuando el certificado falta, venció o no sirve)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cartel_falta_cargar": {
      usos: [USO_DEL_MODELO + " (mensaje sin certificado de producción)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.listado_rotulo_sucursal": {
      usos: [USO_DE_LA_PANTALLA + " (rótulo del selector de sucursal de cada fila)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_pv_guardando": {
      usos: [USO_DE_LA_PANTALLA + " (mientras se agrega)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_titulo": {
      usos: ["page.tsx (migas: Configuración fiscal)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_puntos_de_venta": {
      usos: ["page.tsx (migas: Puntos de venta)"],
      fuente: YA_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
