import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los textos de la ficha de «Emitir factura», «Emitir desde una venta» y «Anular» (`ficha-de-emitir-y-anular-comprobantes.ts`), con sus usos y su fuente,
 * agrupados por quién los decidió. Viven aparte para que la ficha quede bajo el tope de 400 líneas (como `textos-de-ficha-de-cobrar-a-cuenta.ts`).
 * Los comprueba `test/web/ficha-de-emitir-y-anular-comprobantes.test.ts`: todo texto que las pantallas escriben está acá, y nada más.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
export type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;

export const PLANTILLAS = "apps/web/ui/plantillas/facturacion/";

const DE_EMITIR: FuenteDeTexto = {
  decidio:
    "el dueño: prototipo 8B aprobado («Si 7C y 8B», 14/10/2026) y rótulos aprobados tal cual el 03/11/2026 y el 04/11/2026 (D-93, D-95); las condiciones frente al IVA, de la respuesta de ARCA (FEParamGetCondicionIvaReceptor)",
  donde:
    "Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md (pantalla 3, D-93 y D-95); src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (una línea de fuente por texto)",
};
const DE_ANULAR: FuenteDeTexto = {
  decidio:
    "el dueño: pantalla 12A «Anular por importe» y sus textos (D-69 a D-75, cuestionario del carril web del 29/10/2026)",
  donde:
    "Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md (pantalla 2, «Acciones», y Anular); src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts",
};
const DE_LA_CONDICION_DE_VENTA: FuenteDeTexto = {
  decidio:
    "el dueño, 15/12/2026, «B como en Arca» (DEC-FIS-045), y los textos aceptados por el orquestador por la delegación de la fila 173 (DEC-FIS-046)",
  donde:
    "Pedernal-docs 12-referencias-externas/arca-normas-de-comprobantes/rcel-condiciones-de-venta.md y RG 1415 Anexo II B.e; arquitectura/decisiones/registro/DEC-FIS-045.json y DEC-FIS-046.json",
};
const DE_LA_CONFIGURACION: FuenteDeTexto = {
  decidio:
    "el dueño: textos ya aprobados en Datos fiscales y Puntos de venta (D-64, D-67, D-87), que estas pantallas reutilizan en vez de duplicar",
  donde:
    "Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md; src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts",
};
const DEL_NUCLEO: FuenteDeTexto = {
  decidio:
    "el dueño: textos comunes de conexión, reintento y referencia de error, aprobados para todas las pantallas (línea base del catálogo)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (src/capacidades/vocabulario/catalogo-nucleo.ts)",
};
const DE_LA_VENTA_POR_APROBAR: FuenteDeTexto = {
  decidio:
    "POR APROBAR por el dueño (S5 §3): «Venta» de venta-rapida.html, «N.º» de ticket.html y la combinación de emitir.html?estado=venta; no lo aprobó el dueño todavía",
  donde:
    "Pedernal-docs 11-especificaciones/e1-facturador-especificacion.md §10; src/capacidades/vocabulario/catalogo-fiscal-emitir.ts",
};

const DEL_CLIENTE_A_CUENTA: FuenteDeTexto = {
  decidio:
    "el dueño pidió preguntar cuánto queda a cuenta (A-115 y A-119, 29/12/2026); las palabras «Importe a cuenta corriente» las puso el orquestador (fila 173) y esperan su OK",
  donde:
    "arquitectura/decisiones/registro/DEC-FIS-135.json (todavía no está en Pedernal-docs) y autorizaciones-del-dueno.md",
};

const declarar = (
  fuente: FuenteDeTexto,
  usos: readonly string[],
  claves: readonly ClaveDeTexto[],
): Partial<Record<ClaveDeTexto, TextoDeFicha>> =>
  Object.fromEntries(claves.map((clave) => [clave, { usos, fuente }]));

const USO_EMITIR = [`${PLANTILLAS}modelo-de-emision.ts`, `${PLANTILLAS}PasosDeEmision.tsx`];
const USO_ANULAR = [
  `${PLANTILLAS}modelo-de-anulacion.ts`,
  `${PLANTILLAS}PantallaDeAnularComprobante.cliente.tsx`,
];

export const TEXTOS_DE_EMITIR_Y_ANULAR: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>> = {
  ...declarar(DE_EMITIR, USO_EMITIR, [
    "fiscal.pantalla.emitir_titulo",
    "fiscal.pantalla.emitir_paso_revisar",
    "fiscal.pantalla.emitir_revisa_y_emiti",
    "fiscal.pantalla.emitir_agregar_renglon",
    "fiscal.pantalla.emitir_quitar_renglon",
    "fiscal.pantalla.emitir_renglon_numero",
    "fiscal.pantalla.emitir_descripcion",
    "fiscal.pantalla.emitir_cantidad",
    "fiscal.pantalla.emitir_precio",
    "fiscal.pantalla.emitir_precio_con_iva",
    "fiscal.pantalla.emitir_iva",
    "fiscal.pantalla.emitir_nombre",
    "fiscal.pantalla.emitir_punto_de_venta_con_marca",
    "fiscal.pantalla.emitir_condicion_responsable_inscripto",
    "fiscal.pantalla.emitir_condicion_exento",
    "fiscal.pantalla.emitir_condicion_consumidor_final",
    "fiscal.pantalla.emitir_condicion_monotributo",
    "fiscal.pantalla.emitir_condicion_no_categorizado",
    "fiscal.pantalla.emitir_condicion_proveedor_del_exterior",
    "fiscal.pantalla.emitir_condicion_cliente_del_exterior",
    "fiscal.pantalla.emitir_condicion_iva_liberado",
    "fiscal.pantalla.emitir_condicion_monotributista_social",
    "fiscal.pantalla.emitir_condicion_iva_no_alcanzado",
    "fiscal.pantalla.emitir_condicion_monotributo_promovido",
    "fiscal.pantalla.rotulo_cliente",
    "fiscal.pantalla.rotulo_renglones",
    "fiscal.pantalla.rotulo_total",
    "fiscal.pantalla.rotulo_punto_de_venta",
    "fiscal.pantalla.renglon_cuenta",
    "fiscal.pantalla.renglon_iva",
    "fiscal.pantalla.consumidor_final",
    "fiscal.pantalla.listado_rotulo_documento",
    "fiscal.pantalla.documento_cuit",
    "fiscal.pantalla.documento_cuil",
    "fiscal.pantalla.documento_cdi",
    "fiscal.pantalla.documento_dni",
    "fiscal.pantalla.documento_pasaporte",
  ]),
  ...declarar(
    DE_LA_VENTA_POR_APROBAR,
    [`${PLANTILLAS}modelo-de-emision-de-un-ticket.ts`],
    ["fiscal.pantalla.emitir_venta_numero"],
  ),
  ...declarar(DE_ANULAR, USO_ANULAR, [
    "fiscal.pantalla.anular_titulo",
    "fiscal.pantalla.anular_subtitulo",
    "fiscal.pantalla.anular_paso_que",
    "fiscal.pantalla.anular_paso_motivo",
    "fiscal.pantalla.anular_elegi",
    "fiscal.pantalla.anular_el_total",
    "fiscal.pantalla.anular_solo_una_parte",
    "fiscal.pantalla.anular_se_anula_el_total",
    "fiscal.pantalla.anular_facturado",
    "fiscal.pantalla.anular_importe",
    "fiscal.pantalla.anular_importe_con_iva",
    "fiscal.pantalla.anular_a_anular",
    "fiscal.pantalla.anular_a_anular_ahora",
    "fiscal.pantalla.anular_aviso_supera",
    "fiscal.pantalla.anular_aviso_supera_c",
    "fiscal.pantalla.anular_alicuota_exento",
    "fiscal.pantalla.anular_alicuota_no_gravado",
    "fiscal.pantalla.anular_motivo",
    "fiscal.pantalla.anular_motivo_guardado",
    "fiscal.pantalla.anular_contador",
    "fiscal.pantalla.anular_se_va_a_emitir",
    "fiscal.pantalla.anular_total_de_la_factura",
    "fiscal.pantalla.anular_total_de_la_nota_de_debito",
    "fiscal.pantalla.anular_siguiente",
    "fiscal.pantalla.anular_volver",
    "fiscal.pantalla.anular_cancelar",
    "fiscal.pantalla.anular_boton_final",
    "fiscal.pantalla.anular_enviando",
    "fiscal.pantalla.anular_clase_factura",
    "fiscal.pantalla.anular_clase_nota_de_debito",
    "fiscal.pantalla.anular_descripcion",
    "fiscal.pantalla.anular_descripcion_con_iva",
    "fiscal.pantalla.anulacion_parcial",
    "fiscal.pantalla.anulacion_total",
    "fiscal.pantalla.detalle_anular",
    "fiscal.pantalla.detalle_anular_motivo",
  ]),
  ...declarar(
    DE_LA_CONDICION_DE_VENTA,
    [`${PLANTILLAS}condicion-de-venta.ts`],
    [
      "fiscal.pantalla.condicion_de_venta",
      "fiscal.pantalla.condicion_de_venta_contado",
      "fiscal.pantalla.condicion_de_venta_tarjeta_debito",
      "fiscal.pantalla.condicion_de_venta_tarjeta_credito",
      "fiscal.pantalla.condicion_de_venta_cuenta_corriente",
      "fiscal.pantalla.condicion_de_venta_cheque",
      "fiscal.pantalla.condicion_de_venta_transferencia_bancaria",
      "fiscal.pantalla.condicion_de_venta_otra",
      "fiscal.pantalla.condicion_de_venta_otros_medios_electronicos",
    ],
  ),
  ...declarar(DE_LA_CONFIGURACION, USO_EMITIR, [
    "fiscal.pantalla.config_cartel_ninguno_activo",
    "fiscal.pantalla.config_df_condicion_iva",
    "fiscal.pantalla.config_df_domicilio_fiscal",
    "fiscal.pantalla.config_pv_aviso_pruebas",
    "fiscal.pantalla.config_pv_pruebas",
    "error.fiscal_configuracion_datos_invalidos",
  ]),
  ...declarar(
    DEL_NUCLEO,
    [
      `${PLANTILLAS}PantallaDeEmitirFactura.cliente.tsx`,
      `${PLANTILLAS}PantallaDeAnularComprobante.cliente.tsx`,
    ],
    [
      "conexion.enviando",
      "conexion.no_se_puede_enviar",
      "conexion.verificando",
      "estado.reintentar",
      "error.referencia",
    ],
  ),
  ...declarar(
    DEL_CLIENTE_A_CUENTA,
    [`${PLANTILLAS}useACuentaDeLaFactura.cliente.tsx`],
    ["fiscal.pantalla.emitir_importe_a_cuenta", "fiscal.pantalla.emitir_sin_cuenta_corriente"],
  ),
  ...declarar(
    {
      decidio:
        "el dueño, 29/12/2026 (DEC-CCL-047): «Esta factura no suma deuda en la cuenta del cliente.»",
      donde:
        "Pedernal-docs, acta A-111, C10 (copia en arquitectura/decisiones/autorizaciones-del-dueno.md)",
    },
    [`${PLANTILLAS}useACuentaDeLaFactura.cliente.tsx`],
    ["fiscal.pantalla.aviso_no_suma_deuda"],
  ),
  ...declarar(
    {
      decidio:
        "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ningún mensaje deja sin salida (DEC-RES-171)",
      donde:
        "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-171.json del repositorio de código",
    },
    [`${PLANTILLAS}useACuentaDeLaFactura.cliente.tsx`],
    [
      "cuenta_corriente.habilitar.titulo",
      "roles.accion.cuenta_corriente.administrar",
      "reservas.cargar_reserva.pedirlo",
    ],
  ),
};
