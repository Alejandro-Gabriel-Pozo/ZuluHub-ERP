import { TEXTO_DEL_NOMBRE_DE_MOVIMIENTO } from "../capacidades/vocabulario/nombres-de-movimientos-de-caja";
import { texto } from "../capacidades/vocabulario/vocabulario";
import { estadoDeUnComprobanteCargado } from "./ventas-cargadas-exportacion-textos";

/**
 * Los textos del Excel de la caja del día: nombres de hoja, encabezados y valores de celda, todos del catálogo de textos ya aprobados (ninguno es nuevo). Un tipo, estado o nombre que la
 * tabla no conoce sale como celda vacía, nunca con el código interno.
 */
type Clave = Parameters<typeof texto>[1];
const t = (clave: Clave): string => texto({}, clave);

export const nombresDeLasHojas = () => ({
  resumen: t("compras.exportacion.hoja_resumen"),
  movimientos: t("stock.pantalla.movimientos"),
  cobros: t("ventas.ticket.cobros"),
});

/** Una fila por cobro, con la venta y la factura que lo identifican. */
export const encabezadosDeLosCobros = (): readonly string[] => [
  t("compras.exportacion.cabecera.fecha_de_negocio"),
  t("sucursal.etiqueta"),
  t("caja.pantalla.titulo"),
  t("compras.exportacion.cabecera.registrado_el"),
  t("compras.exportacion.cabecera.medio_de_pago"),
  t("ventas.cobro.cuenta_de_cobro"),
  t("ventas.cobro.importe"),
  t("compras.exportacion.cabecera.moneda"),
  t("caja.estado.anulado"),
  t("reservas.cuenta.devuelto"),
  t("cierre.conciliacion.correcciones"),
  t("ventas.anulaciones.ticket"),
  t("caja.exportacion.estado_del_ticket"),
  t("caja.exportacion.total_del_ticket"),
  t("fiscal.pantalla.tipo_factura"),
  t("fiscal.pantalla.rotulo_punto_de_venta"),
  t("ventas_cargadas.carga.numero"),
  t("compras.exportacion.cabecera.estado_de_la_factura"),
  t("compras.exportacion.cabecera.registrado_por"),
];

export const encabezadosDelResumen = (): readonly string[] => [
  t("compras.exportacion.cabecera.fecha_de_negocio"),
  t("sucursal.etiqueta"),
  t("fiscal.pantalla.listado_rotulo_estado"),
  t("compras.exportacion.cabecera.medio_de_pago"),
  t("ventas.cobro.cuenta_de_cobro"),
  t("cierre.conciliacion.registrado"),
  t("ventas.cobro.cobrado"),
  t("reservas.cuenta.devuelto"),
  t("cierre.conciliacion.correcciones"),
  t("cierre.conciliacion.declarado"),
  t("caja.arqueo.diferencia"),
  t("stock.pantalla.conteo"),
  t("compras.exportacion.cabecera.moneda"),
];

export const encabezadosDeLosMovimientos = (): readonly string[] => [
  t("compras.exportacion.cabecera.fecha_de_negocio"),
  t("sucursal.etiqueta"),
  t("compras.exportacion.cabecera.registrado_el"),
  t("compras.factura.tipo"),
  t("stock.accion.motivo"),
  t("compras.exportacion.cabecera.medio_de_pago"),
  t("ventas.cobro.cuenta_de_cobro"),
  t("ventas.cobro.importe"),
  t("compras.exportacion.cabecera.moneda"),
  t("caja.estado.anulado"),
  t("compras.exportacion.cabecera.registrado_por"),
];

const rotulo = (tabla: Readonly<Record<string, Clave>>, codigo: string): string | null =>
  Object.hasOwn(tabla, codigo) ? t(tabla[codigo] as Clave) : null;

const ESTADOS_DE_LA_JORNADA: Readonly<Record<string, Clave>> = {
  SIN_ACTIVIDAD: "caja.estado.abierta",
  ABIERTA: "caja.estado.abierta",
  EN_AUDITORIA: "cierre.estado.en_auditoria",
  CERRADA: "caja.estado.cerrada",
};

const ESTADOS_DE_CONTEO: Readonly<Record<string, Clave>> = {
  CONTADO: "caja.arqueo.contado",
  DECLARADO: "cierre.conciliacion.declarado",
  CONFORME: "caja.conforme",
  SIN_DATO: "caja.sin_declarar",
};

const TIPOS_DE_MEDIO: Readonly<Record<string, Clave>> = {
  EFECTIVO: "caja.medios.tipo.efectivo",
  TARJETA_DEBITO: "caja.medios.tipo.tarjeta_debito",
  TARJETA_CREDITO: "caja.medios.tipo.tarjeta_credito",
  TRANSFERENCIA: "caja.medios.tipo.transferencia",
  QR: "caja.medios.tipo.qr",
  OTRO: "caja.medios.tipo.otro",
};

export const textoDelEstadoDeLaJornada = (estado: string): string | null =>
  rotulo(ESTADOS_DE_LA_JORNADA, estado);
export const textoDelEstadoDeConteo = (estado: string): string | null =>
  rotulo(ESTADOS_DE_CONTEO, estado);
/** El nombre propio del medio y, si no tiene, el de su tipo. */
export const textoDelMedio = (tipo: string, nombre: string | null): string | null =>
  nombre ?? rotulo(TIPOS_DE_MEDIO, tipo);
export const textoDelMovimiento = (nombre: string): string | null =>
  rotulo(TEXTO_DEL_NOMBRE_DE_MOVIMIENTO, nombre);
const ESTADOS_DEL_TICKET: Readonly<Record<string, Clave>> = {
  EMITIDO: "ventas.ticket.estado.por_cobrar",
  COBRADO: "ventas.cobro.cobrado",
  CORTESIA: "ventas.ticket.estado.cortesia",
  ANULADO: "ventas.ticket.anulado",
};

const ESTADOS_DE_LA_FACTURA_DEL_SISTEMA: Readonly<Record<string, Clave>> = {
  PENDIENTE: "fiscal.pantalla.estado_pendiente",
  EN_VALIDACION: "fiscal.pantalla.estado_en_validacion",
  AUTORIZADO: "fiscal.pantalla.estado_autorizado",
  INCIERTO: "fiscal.pantalla.estado_incierto",
  CONFLICTO: "fiscal.pantalla.estado_conflicto",
};

const FORMAS_DE_SALDADO: Readonly<Record<string, Clave>> = {
  COBRADO: "ventas.cobro.cobrado",
  NOTA_DE_CREDITO: "ventas.ticket.estado.saldado_con_nota_de_credito",
  COMPENSACION: "ventas.ticket.estado.saldado_por_compensacion",
};

/** El estado como lo dice «Tickets del día»: una venta a cuenta ya saldada dice con qué, no «Por cobrar». */
export const textoDelEstadoDelTicket = (
  ticket: Readonly<{ estado: string; saldadoCon: readonly string[] }>,
): string | null => {
  if (ticket.saldadoCon.length === 0) return rotulo(ESTADOS_DEL_TICKET, ticket.estado);
  const formas = ticket.saldadoCon.map((f) => rotulo(FORMAS_DE_SALDADO, f));
  return formas.includes(null) ? null : formas.join(" · ");
};
export const textoDelEstadoDeLaFactura = (
  factura: Readonly<{ origen: "SISTEMA" | "CARGADA"; estado: string }>,
): string | null =>
  factura.origen === "CARGADA"
    ? estadoDeUnComprobanteCargado(factura.estado)
    : rotulo(ESTADOS_DE_LA_FACTURA_DEL_SISTEMA, factura.estado);

export const textoDeSiONo = (valor: boolean): string =>
  t(valor ? "exportacion_de_cuenta_corriente.si" : "exportacion_de_cuenta_corriente.no");
