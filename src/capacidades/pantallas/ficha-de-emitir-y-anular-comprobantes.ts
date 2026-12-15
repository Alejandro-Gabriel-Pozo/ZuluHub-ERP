import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS «EMITIR FACTURA», «EMITIR DESDE UNA VENTA» Y «ANULAR» DEL FACTURADOR (DDD:174: toda pantalla tiene ficha). Tres rutas que hasta
 * ahora figuraban como pendientes en `arquitectura/pantallas/paginas-sin-ficha.json`: emitir una factura por pasos (`/facturacion/comprobantes/emitir`, 8B),
 * facturar un ticket ya vendido (`/facturacion/comprobantes/emitir/venta/[ticketId]`, E1) y anular un comprobante con una nota de crédito por importe
 * (`/facturacion/comprobantes/[id]/anular`, 12A). DESCRIBE LO QUE YA EXISTE: no agrega botones, textos, campos ni permisos. La comprueba
 * `test/web/ficha-de-emitir-y-anular-comprobantes.test.ts` contra el catálogo de textos, el de permisos, el registro de datos y los archivos de las pantallas
 * (todo texto que resuelven está declarado acá). Previene: un botón, un campo o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 *
 * Lo que la ficha declara tal cual es, sin maquillarlo:
 *  1. Emitir y Emitir desde una venta NO esconden «Emitir factura» a quien no puede: llegar a la pantalla ya pasa por el enlace del Listado o de Pendientes,
 *     que solo ve quien puede, y si igual llega, el servidor rechaza con su motivo (interfaz sobria, CLAUDE.md). Por eso `sinPermiso: "RECHAZA_EL_SERVIDOR"`.
 *     Anular sí se ofrece solo a quien puede emitir notas de crédito (la página lo mira antes de dibujar).
 *  2. Tres campos siguen con el dato `pendiente` (deuda registrada `campos-sin-dato--web`): la descripción y la alícuota del renglón y el punto de venta de
 *     «Revisar»; y el motivo de Anular es un `textarea` crudo (`campos-sin-dato--web-textarea`). La ficha los nombra para que no se pierdan.
 *  3. «Venta N.º {numero}» (Emitir desde una venta) figura en el catálogo como POR APROBAR por el dueño (E1 §10, S5 §3): la fuente lo dice.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace:
    Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }> | Readonly<{ paso: string }>;
  /** Sin permiso: el botón no se ofrece (`AUSENTE`) o se ofrece y el servidor rechaza con su motivo (`RECHAZA_EL_SERVIDOR`). */
  sinPermiso: "AUSENTE" | "RECHAZA_EL_SERVIDOR";
}>;
type CampoDeFicha = Readonly<{ id: string; ruta: string; dato: string; rotulo: ClaveDeTexto }>;

export type FichaDeEmitirYAnular = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige lo que la ruta hace (la de su acción de servidor). */
  accesos: Readonly<Record<string, ClaveAccion>>;
  campos: readonly CampoDeFicha[];
  botones: readonly BotonDeFicha[];
  /** Los estados de la pantalla: el texto aprobado, o `DEL_SERVIDOR` si se ve el motivo que devuelve el servidor (`ErrorDelDetalle`). */
  estados: Readonly<
    Record<
      "VERIFICANDO" | "SIN_CONEXION" | "RECHAZO" | "SIN_PERMISO",
      ClaveDeTexto | "DEL_SERVIDOR"
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const PLANTILLAS = "apps/web/ui/plantillas/facturacion/";
const EMITIR = "/facturacion/comprobantes/emitir";
const EMITIR_VENTA = "/facturacion/comprobantes/emitir/venta/[ticketId]";
const ANULAR = "/facturacion/comprobantes/[id]/anular";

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

export const FICHA_DE_EMITIR_Y_ANULAR = {
  archivos: [
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/emitir/page.tsx",
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/emitir/venta/[ticketId]/page.tsx",
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/[id]/anular/page.tsx",
    "apps/web/app/s/app/acciones-de-facturacion.ts",
    "apps/web/app/s/app/acciones-de-facturar-tickets.ts",
    `${PLANTILLAS}CampoDeCondicionDeVenta.tsx`,
    `${PLANTILLAS}PantallaDeAnularComprobante.cliente.tsx`,
    `${PLANTILLAS}PantallaDeEmitirDesdeUnTicket.cliente.tsx`,
    `${PLANTILLAS}PantallaDeEmitirFactura.cliente.tsx`,
    `${PLANTILLAS}PasosDeEmision.tsx`,
    `${PLANTILLAS}condicion-de-venta.ts`,
    `${PLANTILLAS}eleccion-de-anulacion.ts`,
    `${PLANTILLAS}eleccion-de-emision.ts`,
    `${PLANTILLAS}modelo-de-anulacion.ts`,
    `${PLANTILLAS}modelo-de-emision-de-un-ticket.ts`,
    `${PLANTILLAS}modelo-de-emision.ts`,
    `${PLANTILLAS}pedido-de-anulacion.ts`,
    `${PLANTILLAS}pedido-de-emision-de-un-ticket.ts`,
    `${PLANTILLAS}pedido-de-emision.ts`,
    `${PLANTILLAS}useEnvioDeLaAnulacion.cliente.tsx`,
    `${PLANTILLAS}useEnvioDeLaEmision.cliente.tsx`,
  ],
  rutas: [EMITIR, EMITIR_VENTA, ANULAR],
  accesos: {
    [EMITIR]: "comprobantes.emitir_manual",
    [EMITIR_VENTA]: "comprobantes.emitir",
    [ANULAR]: "notas_de_credito.emitir",
  },
  campos: [
    {
      id: "documento",
      ruta: EMITIR,
      dato: "documento-de-identidad",
      rotulo: "fiscal.pantalla.listado_rotulo_documento",
    },
    {
      id: "nombre",
      ruta: EMITIR,
      dato: "nombre-o-razon-social",
      rotulo: "fiscal.pantalla.emitir_nombre",
    },
    {
      id: "domicilio",
      ruta: EMITIR,
      dato: "domicilio-libre",
      rotulo: "fiscal.pantalla.config_df_domicilio_fiscal",
    },
    {
      id: "condicion-iva",
      ruta: EMITIR,
      dato: "condicion-iva",
      rotulo: "fiscal.pantalla.config_df_condicion_iva",
    },
    {
      id: "condicion-de-venta",
      ruta: EMITIR,
      dato: "condicion-de-venta",
      rotulo: "fiscal.pantalla.condicion_de_venta",
    },
    {
      id: "descripcion",
      ruta: EMITIR,
      dato: "pendiente",
      rotulo: "fiscal.pantalla.emitir_descripcion",
    },
    { id: "cantidad", ruta: EMITIR, dato: "cantidad", rotulo: "fiscal.pantalla.emitir_cantidad" },
    {
      id: "precio",
      ruta: EMITIR,
      dato: "importe",
      rotulo: "fiscal.pantalla.emitir_precio_con_iva",
    },
    { id: "alicuota", ruta: EMITIR, dato: "pendiente", rotulo: "fiscal.pantalla.emitir_iva" },
    {
      id: "punto-de-venta",
      ruta: EMITIR,
      dato: "pendiente",
      rotulo: "fiscal.pantalla.rotulo_punto_de_venta",
    },
    {
      id: "documento",
      ruta: EMITIR_VENTA,
      dato: "documento-de-identidad",
      rotulo: "fiscal.pantalla.listado_rotulo_documento",
    },
    {
      id: "nombre",
      ruta: EMITIR_VENTA,
      dato: "nombre-o-razon-social",
      rotulo: "fiscal.pantalla.emitir_nombre",
    },
    {
      id: "domicilio",
      ruta: EMITIR_VENTA,
      dato: "domicilio-libre",
      rotulo: "fiscal.pantalla.config_df_domicilio_fiscal",
    },
    {
      id: "condicion-iva",
      ruta: EMITIR_VENTA,
      dato: "condicion-iva",
      rotulo: "fiscal.pantalla.config_df_condicion_iva",
    },
    {
      id: "condicion-de-venta",
      ruta: EMITIR_VENTA,
      dato: "condicion-de-venta",
      rotulo: "fiscal.pantalla.condicion_de_venta",
    },
    {
      id: "punto-de-venta",
      ruta: EMITIR_VENTA,
      dato: "pendiente",
      rotulo: "fiscal.pantalla.rotulo_punto_de_venta",
    },
    {
      id: "importe-por-alicuota",
      ruta: ANULAR,
      dato: "importe",
      rotulo: "fiscal.pantalla.anular_importe_con_iva",
    },
    {
      id: "condicion-de-venta",
      ruta: ANULAR,
      dato: "condicion-de-venta",
      rotulo: "fiscal.pantalla.condicion_de_venta",
    },
    {
      id: "motivo",
      ruta: ANULAR,
      dato: "sin-dato (textarea crudo, deuda campos-sin-dato--web-textarea)",
      rotulo: "fiscal.pantalla.anular_motivo",
    },
  ],
  botones: [
    {
      id: "siguiente",
      texto: "fiscal.pantalla.anular_siguiente",
      hace: { paso: "el siguiente" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "volver",
      texto: "fiscal.pantalla.anular_volver",
      hace: { paso: "el anterior" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "agregar-renglon",
      texto: "fiscal.pantalla.emitir_agregar_renglon",
      hace: { paso: "el mismo (un renglón más)" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "quitar-renglon",
      texto: "fiscal.pantalla.emitir_quitar_renglon",
      hace: { paso: "el mismo (un renglón menos)" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "emitir-factura",
      texto: "fiscal.pantalla.emitir_titulo",
      hace: { envia: "comprobantes.emitir_manual" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "emitir-factura-de-la-venta",
      texto: "fiscal.pantalla.emitir_titulo",
      hace: { envia: "comprobantes.emitir" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "reintentar",
      texto: "estado.reintentar",
      hace: { envia: "comprobantes.emitir_manual" },
      sinPermiso: "RECHAZA_EL_SERVIDOR",
    },
    {
      id: "anular-solo-una-parte",
      texto: "fiscal.pantalla.anular_solo_una_parte",
      hace: { paso: "el mismo (importe por alícuota)" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-el-total",
      texto: "fiscal.pantalla.anular_el_total",
      hace: { paso: "el mismo (el total)" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-cancelar",
      texto: "fiscal.pantalla.anular_cancelar",
      hace: { navega: "/facturacion/comprobantes/[id]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-comprobante",
      texto: "fiscal.pantalla.anular_boton_final",
      hace: { envia: "notas_de_credito.emitir" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: {
    VERIFICANDO: "conexion.verificando",
    SIN_CONEXION: "conexion.no_se_puede_enviar",
    RECHAZO: "DEL_SERVIDOR",
    SIN_PERMISO: "DEL_SERVIDOR",
  },
  textos: {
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
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeEmitirYAnular;
