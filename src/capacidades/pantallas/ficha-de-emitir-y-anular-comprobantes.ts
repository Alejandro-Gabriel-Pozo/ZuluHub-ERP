import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";
import {
  PLANTILLAS,
  TEXTOS_DE_EMITIR_Y_ANULAR,
  type TextoDeFicha,
} from "./textos-de-ficha-de-emitir-y-anular";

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

const EMITIR = "/facturacion/comprobantes/emitir";
const EMITIR_VENTA = "/facturacion/comprobantes/emitir/venta/[ticketId]";
const ANULAR = "/facturacion/comprobantes/[id]/anular";
const SENA = "/facturacion/comprobantes/pendientes/sena";

export const FICHA_DE_EMITIR_Y_ANULAR = {
  archivos: [
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/emitir/page.tsx",
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/emitir/venta/[ticketId]/page.tsx",
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/[id]/anular/page.tsx",
    "apps/web/app/s/app/acciones-de-facturacion.ts",
    "apps/web/app/s/app/acciones-de-facturar-tickets.ts",
    `${PLANTILLAS}CampoDeCondicionDeVenta.tsx`,
    `${PLANTILLAS}ClienteDelDirectorio.cliente.tsx`,
    `${PLANTILLAS}useACuentaDeLaFactura.cliente.tsx`,
    `${PLANTILLAS}a-cuenta.ts`,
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
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/pendientes/sena/page.tsx",
    "apps/web/app/s/app/acciones-de-factura-de-sena.ts",
    `${PLANTILLAS}PantallaDeFacturarSena.cliente.tsx`,
    `${PLANTILLAS}modelo-de-factura-de-sena.ts`,
  ],
  rutas: [EMITIR, EMITIR_VENTA, ANULAR, SENA],
  accesos: {
    [EMITIR]: "comprobantes.emitir_manual",
    [EMITIR_VENTA]: "comprobantes.emitir",
    [ANULAR]: "notas_de_credito.emitir",
    [SENA]: "comprobantes.emitir",
  },
  campos: [
    {
      id: "alicuota",
      ruta: SENA,
      dato: "alicuota-de-renglon-de-factura",
      rotulo: "fiscal.pantalla.emitir_iva",
    },
    {
      id: "condicion-de-venta",
      ruta: SENA,
      dato: "condicion-de-venta",
      rotulo: "fiscal.pantalla.condicion_de_venta",
    },
    {
      id: "busqueda-del-directorio",
      ruta: EMITIR,
      dato: "busqueda-de-cliente-de-la-factura-a-mano",
      rotulo: "fiscal.pantalla.rotulo_cliente",
    },
    {
      id: "cliente-del-directorio",
      ruta: EMITIR,
      dato: "cliente-de-la-factura-a-mano",
      rotulo: "fiscal.pantalla.rotulo_cliente",
    },
    {
      id: "importe-a-cuenta",
      ruta: EMITIR,
      dato: "importe-a-cuenta-de-la-factura",
      rotulo: "fiscal.pantalla.emitir_importe_a_cuenta",
    },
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
  textos: TEXTOS_DE_EMITIR_Y_ANULAR,
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeEmitirYAnular;
