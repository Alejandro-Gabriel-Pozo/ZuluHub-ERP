import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «ACTIVAR FACTURACIÓN» DE CONFIGURACIÓN FISCAL (DEC-FIS-049; DDD:174: toda pantalla tiene su ficha). Declara lo que la pantalla
 * ofrece: ruta y archivos, el acceso, los botones con la acción de permiso que cada uno envía, los estados y cada texto con SU uso y SU fuente. Misma forma
 * que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba `ficha-de-activar-facturacion.test.ts` contra el catálogo de textos y el de
 * permisos. No crea acciones ni permisos: declara los que ya existen (módulo `facturacion` y `administracion`).
 * Se llega desde el botón «Pasar a producción» del punto de venta de pruebas (sin fila nueva de menú). Es de solo lectura: revisa tres pasos contra ARCA al abrirse y
 * orienta; al pasar, el servidor vuelve a verificar todo (D-77). Qué se ve sin el permiso: «Pasar a producción» sale apagado (el servidor lo deja o no); «Usar {número}» también
 * (es la edición del punto de venta); lo demás es lectura. Todo rechazo sin texto propio sale con el genérico.
 * Fuera hasta verificar (la maqueta los marca NV): la ruta del servicio en el Administrador de Relaciones, la ruta de «Adherir servicio», la ruta del punto de venta bloqueado y la
 * columna «Sistema» del A/B/M. Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 */

const MAQUETA_APROBADA = {
  decidio:
    "el dueño, 15/12/2026 («Bien, está bien» sobre la maqueta v5 «Activar facturación», vía el orquestador; DEC-FIS-049); por delegación (fila 173) el orquestador aceptó el inventario de textos el 15/12/2026",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Activar facturación» v5 (claude.ai/artifact/F8x6fZM4myRuycZKhYiM6X, tabla «Inventario de textos») y arquitectura/decisiones/registro/DEC-FIS-049.json",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño (textos de Configuración fiscal y de los errores de ARCA, DEC-0741, ya en el catálogo), reutilizados tal cual por el inventario aceptado el 15/12/2026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 305, DEC-0741) y catalogo-fiscal-configuracion.ts / catalogo-fiscal.ts",
} as const;
const USO_DE_LA_PANTALLA = "ActivarFacturacion.cliente.tsx";
const USO_DEL_MODELO = "modelo-de-activar-facturacion.ts";

export const FICHA_DE_ACTIVAR_FACTURACION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/configuracion-fiscal/puntos-de-venta/[id]/activar/page.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/ActivarFacturacion.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/PasarAProduccion.cliente.tsx",
    "apps/web/ui/plantillas/configuracion-fiscal/modelo-de-activar-facturacion.ts",
  ],
  rutas: ["/configuracion-fiscal/puntos-de-venta/[id]/activar"],
  titulo: "fiscal.pantalla.activar_titulo",
  acceso: "puntos_de_venta.cambiar_ambiente",
  botones: [
    {
      id: "revisar",
      texto: "fiscal.pantalla.activar_revisar",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/[id]/activar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "copiar",
      texto: "fiscal.pantalla.config_cert_copiar",
      hace: { navega: "/configuracion-fiscal/puntos-de-venta/[id]/activar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cargar-certificado",
      texto: "fiscal.pantalla.config_cert_cargar",
      hace: { navega: "/configuracion-fiscal/certificado-de-arca" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "datos-fiscales",
      texto: "fiscal.pantalla.config_fila_datos_fiscales",
      hace: { navega: "/configuracion-fiscal/datos-fiscales" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "usar",
      texto: "fiscal.pantalla.activar_pv_usar",
      hace: { envia: "puntos_de_venta.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "pasar-a-produccion",
      texto: "fiscal.pantalla.config_pv_pasar_a_produccion",
      hace: { envia: "puntos_de_venta.cambiar_ambiente" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.activar_titulo": {
      usos: ["título de la pantalla y de la pestaña", "primera línea de «Copiar»"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_paso_servicio": {
      usos: [USO_DEL_MODELO + " (nombre del paso 2)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_estado_ok": {
      usos: [USO_DEL_MODELO + " (estado de un paso en orden, en texto y no solo ícono)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_estado_falla": {
      usos: [USO_DEL_MODELO + " (estado del paso que falló)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_revisar": {
      usos: [USO_DE_LA_PANTALLA + " (botón: volver a revisar)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_revisando": {
      usos: [USO_DE_LA_PANTALLA + " (estado mientras revisa)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_en_arca": {
      usos: [USO_DE_LA_PANTALLA + " (rótulo sobre cada ruta)", "línea de «Copiar»"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_ruta_pv_monotributo": {
      usos: [USO_DEL_MODELO + " (ruta del paso del punto de venta, monotributista)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_ruta_pv_inscripto": {
      usos: [USO_DEL_MODELO + " (ruta del paso del punto de venta, responsable inscripto)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_pv_disponibles": {
      usos: [USO_DEL_MODELO + " (cuando ARCA lista otros puntos de venta habilitados)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_pv_usar": {
      usos: [USO_DEL_MODELO + " (un botón por número de ARCA que el servidor ofrece)"],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.activar_aviso_en_linea": {
      usos: [
        USO_DEL_MODELO +
          " (paso del punto de venta con falla; es una inferencia, por eso «lo más probable»)",
      ],
      fuente: MAQUETA_APROBADA,
    },
    "fiscal.pantalla.config_titulo": {
      usos: ["page.tsx (migas: Configuración fiscal)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_puntos_de_venta": {
      usos: ["page.tsx (migas: Puntos de venta)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cert_certificado": {
      usos: [USO_DEL_MODELO + " (nombre del paso 1)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_pv_titulo_con_numero": {
      usos: [USO_DEL_MODELO + " (nombre del paso 3)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cartel_pendiente": {
      usos: [USO_DEL_MODELO + " (estado de los pasos que todavía no se pudieron mirar)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cartel_falta_cargar": {
      usos: [USO_DEL_MODELO + " (mensaje del paso 1 sin certificado)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cert_cargar": {
      usos: [USO_DE_LA_PANTALLA + " (botón del paso 1 con falla)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_cert_copiar": {
      usos: [USO_DE_LA_PANTALLA + " (copia lo que falta para mandárselo al contador; uso nuevo)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_pv_pasar_a_produccion": {
      usos: ["PasarAProduccion.cliente.tsx (botón final y botón de la ventana de confirmación)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_pv_ventana_titulo": {
      usos: ["PasarAProduccion.cliente.tsx (título de la ventana de confirmación, D-48)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_pv_cancelar": {
      usos: ["PasarAProduccion.cliente.tsx (cerrar la ventana sin pasar)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_pv_guardando": {
      usos: ["PasarAProduccion.cliente.tsx (mientras cambia el ambiente)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_df_condicion_iva": {
      usos: [USO_DE_LA_PANTALLA + " (condición cargada, con el enlace a Datos fiscales)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.config_fila_datos_fiscales": {
      usos: [USO_DE_LA_PANTALLA + " (enlace para corregir la condición)"],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.emitir_condicion_monotributo": {
      usos: [
        USO_DEL_MODELO +
          " (rótulo de la ruta cuando no se conoce la condición, y condición cargada)",
      ],
      fuente: YA_APROBADO,
    },
    "fiscal.pantalla.emitir_condicion_responsable_inscripto": {
      usos: [
        USO_DEL_MODELO +
          " (rótulo de la ruta cuando no se conoce la condición, y condición cargada)",
      ],
      fuente: YA_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
