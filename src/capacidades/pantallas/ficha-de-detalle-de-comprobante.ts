import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DEL DETALLE DE UN COMPROBANTE (DDD:174). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-comprobantes.test.ts`. La fuente de cada texto es la que dice el catálogo, citada tal cual. Sin permiso, «Emitir» no se ofrece y «Anular» sale apagado con su motivo: decide el servidor.
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_1 = {
  decidio:
    "según el catálogo: «La etiqueta junto al estado ‹Autorizada›. CONTRATO D-29: ‹Anulación parcial› o ‹Anulación total›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «Los avisos por estado. ‹Validando con ARCA…› GUIA §1.2 y PROTO; ‹Todavía no tiene número.› PROTO (sin la segunda frase del prototipo); ‹ARCA no respondió a tiempo› y ‹Lo confirmamos solos en unos minutos. No lo emitas de nuevo.› GUIA §1.2…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    "según el catálogo: «Rótulos de los datos. PROTO: ‹Fecha›, ‹CAE›, ‹Cliente›, ‹Renglones›, ‹Total› y ‹CAE … · vence 24/10/2026›. ‹Punto de venta›: CONTRATO (‹Punto de venta y origen› entre lo que se ve). No hay rótulo ‹Número›: ya está en el título.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    'según el catálogo: «Qué es el comprobante: ‹Factura B 0001-00001234› (CONTRATO: ‹Título "Factura B 0001-00001234"›; GUIA: ‹Corresponde a Factura B 0001-00000042 del 14/10/2026›; ‹nota de crédito› y ‹nota de débito› en GUIA, en minúscula dentro de una frase).»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «El cliente: el consumidor final (PROTO) y el tipo de documento (GUIA: ‹CUIT o DNI›; CUIL, CDI y Pasaporte: aprobados por el backend en su mensaje del 2026-10-28)…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio:
    "según el catálogo: «CONTRATO (pantalla 2, ‹Acciones›): ‹Anular con nota de crédito› es la acción del Detalle; GUIA §1.2 (estados del comprobante) y el dueño, 2026-10-28 (‹Ver y Anular con nota de crédito›), lo nombran igual.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (cuestionario en la sesión web del carril web; fuente D-10 y D-70): el motivo del botón apagado en el Detalle de una factura o una nota de débito que no está Autorizada.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio:
    "según el catálogo: «Los siete estados de un comprobante (D-25). CONTRATO D-25: ‹Pendiente = Pendiente de enviar; En validación = Validando; Autorizado = Autorizada; Rechazado = Rechazada; Incierto = Confirmando; Conflicto = Requiere revisión; Descartado = Descartada›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_9 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111: el botón del Detalle que abre la vista imprimible.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_10 = {
  decidio: "según el catálogo: «Un renglón: ‹2 × $ 4.500,00 · IVA 21 %› (PROTO).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_11 = {
  decidio:
    "según el catálogo: «La alícuota ({alicuota}: 21, 10,5, 27, 5, 2,5, 0) sale de `Desc` de la grabación ARCA `corrida1/014-FEParamGetTiposIva-respuesta-http200.xml` (‹21%›, ‹10.5%›, ‹27%›, ‹5%›, ‹2.5%›, ‹0%›): el número coincide…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_12 = {
  decidio:
    'según el catálogo: «Lo ya anulado: CONTRATO D-29 ‹Ya anulado con notas de crédito› y CONTRATO ‹Se muestra "Sin notas"›.»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_13 = {
  decidio: "según el catálogo: «PROTO: <title>Comprobante</title>.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;

const FUENTE_14 = {
  decidio:
    "el dueño, 29/12/2026 (D1 b y C4): «Resincronizar», «Reintentar» y «Descartar» (DEC-FIS-138)",
  donde: "arquitectura/decisiones/autorizaciones-del-dueno.md",
} as const;
const FUENTE_15 = {
  decidio:
    "según el catálogo: textos genéricos ya en uso en otras hojas de confirmación (se reutilizan)",
  donde: "src/capacidades/vocabulario/catalogo-*.ts (comentario de cada clave)",
} as const;

const FUENTE_16 = {
  decidio:
    "el dueño, 31/12/2026: «saber que esta abierto y poder rastrear porqué» (DEC-CCL-058); las palabras nuevas son supuestos (DEC-CCL-059)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-058.json y DEC-CCL-059.json",
} as const;
const COBERTURA = "modelo-de-cobertura.ts";

export const FICHA_DE_DETALLE_DE_UN_COMPROBANTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/[id]/page.tsx",
    "apps/web/ui/plantillas/facturacion/PantallaDeDetalleDeComprobante.tsx",
    "apps/web/ui/plantillas/facturacion/modelo-del-detalle.ts",
    "apps/web/ui/plantillas/facturacion/AccionesDelComprobante.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/gestion-del-comprobante.ts",
    "apps/web/ui/plantillas/facturacion/BloqueDeCobertura.tsx",
    "apps/web/ui/plantillas/facturacion/modelo-de-cobertura.ts",
  ],
  rutas: ["/facturacion/comprobantes/[id]"],
  titulo: "fiscal.pantalla.titulo",
  acceso: "comprobantes.ver",
  botones: [
    {
      id: "ver-para-imprimir",
      texto: "fiscal.pantalla.imprimir_boton",
      hace: { navega: "/facturacion/comprobantes/[id]/imprimir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular",
      texto: "fiscal.pantalla.detalle_anular",
      hace: { navega: "/facturacion/comprobantes/[id]/anular" },
      sinPermiso: "APAGADO",
    },
    {
      id: "resincronizar",
      texto: "fiscal.pantalla.accion_resincronizar",
      hace: { envia: "series.resincronizar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reintentar",
      texto: "estado.reintentar",
      hace: { envia: "comprobantes.reintentar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "descartar",
      texto: "fiscal.pantalla.accion_descartar",
      hace: { envia: "comprobantes.descartar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.accion_resincronizar": t(FUENTE_14, "AccionesDelComprobante.cliente.tsx"),
    "fiscal.pantalla.accion_descartar": t(FUENTE_14, "AccionesDelComprobante.cliente.tsx"),
    "estado.reintentar": t(FUENTE_14, "AccionesDelComprobante.cliente.tsx"),
    "reservas.reserva.ver_reserva": {
      usos: ["page.tsx (de la factura de una estadía a su reserva)"],
      fuente: {
        decidio:
          "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ningún mensaje deja sin salida; se reusa el texto ya aprobado (DEC-RES-171)",
        donde: "src/capacidades/vocabulario; DEC-PAN-138",
      },
    },
    "caja.accion.cancelar": t(
      FUENTE_15,
      "AccionesDelComprobante.cliente.tsx (confirmar descartar)",
    ),
    "vidriera.producto.cerrar": t(
      FUENTE_15,
      "AccionesDelComprobante.cliente.tsx (confirmar descartar)",
    ),
    "conexion.no_se_puede_enviar": t(FUENTE_15, "AccionesDelComprobante.cliente.tsx"),
    "fiscal.pantalla.anulacion_parcial": t(FUENTE_1, "modelo-del-detalle.ts"),
    "fiscal.pantalla.anulacion_total": t(FUENTE_1, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_conflicto_detalle": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_conflicto_titulo": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_incierto_detalle": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_incierto_titulo": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_rechazado_titulo": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_validando_detalle": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.aviso_validando_titulo": t(FUENTE_2, "modelo-del-detalle.ts"),
    "fiscal.pantalla.cae_con_vencimiento": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.comprobante_con_numero": t(FUENTE_4, "modelo-del-detalle.ts"),
    "fiscal.pantalla.comprobante_sin_numero": t(FUENTE_4, "modelo-del-detalle.ts"),
    "fiscal.pantalla.consumidor_final": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.corresponde_a": t(FUENTE_4, "modelo-del-detalle.ts"),
    "fiscal.pantalla.detalle_anular": t(
      FUENTE_6,
      "modelo-de-anulacion.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.detalle_anular_motivo": t(
      FUENTE_7,
      "modelo-de-anulacion.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.documento": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.documento_cdi": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.documento_cuil": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.documento_cuit": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.documento_dni": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.documento_pasaporte": t(FUENTE_5, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_autorizado": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_conflicto": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_descartado": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_en_validacion": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_incierto": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_pendiente": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.estado_rechazado": t(FUENTE_8, "modelo-del-detalle.ts"),
    "fiscal.pantalla.imprimir_boton": t(FUENTE_9, "modelo-del-detalle.ts"),
    "fiscal.pantalla.renglon_cuenta": t(FUENTE_10, "modelo-del-detalle.ts"),
    "fiscal.pantalla.renglon_iva": t(FUENTE_11, "modelo-del-detalle.ts"),
    "fiscal.pantalla.rotulo_cae": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.rotulo_cliente": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.rotulo_fecha": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.rotulo_punto_de_venta": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.rotulo_renglones": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.rotulo_total": t(FUENTE_3, "modelo-del-detalle.ts"),
    "fiscal.pantalla.sin_notas": t(FUENTE_12, "modelo-del-detalle.ts"),
    "fiscal.pantalla.tipo_factura": t(FUENTE_4, "modelo-del-detalle.ts"),
    "fiscal.pantalla.tipo_nota_de_credito": t(FUENTE_4, "modelo-del-detalle.ts"),
    "fiscal.pantalla.tipo_nota_de_debito": t(FUENTE_4, "modelo-del-detalle.ts"),
    "fiscal.pantalla.titulo": t(FUENTE_13, "comprobantes/[id]/page.tsx"),
    "fiscal.pantalla.ya_anulado": t(FUENTE_12, "modelo-del-detalle.ts"),
    "cuenta_corriente.factura.titulo": t(FUENTE_16, COBERTURA),
    "cuenta_corriente.factura.saldada": t(FUENTE_16, COBERTURA),
    "cuenta_corriente.factura.sin_movimientos": t(FUENTE_16, COBERTURA),
    "cuenta_corriente.movimiento.cobranza": t(FUENTE_16, COBERTURA),
    "cuenta_corriente.movimiento.compensacion": t(FUENTE_16, COBERTURA),
    "cuenta_corriente.movimiento.movimiento": t(FUENTE_16, COBERTURA),
    "compras.cuenta.saldo_a_favor": t(FUENTE_16, COBERTURA),
    "ventas.cobro.falta_cobrar": t(FUENTE_16, COBERTURA),
    "ventas.anulaciones.a_cuenta_corriente": t(FUENTE_16, COBERTURA),
    "caja.estado.anulado": t(FUENTE_16, COBERTURA),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
