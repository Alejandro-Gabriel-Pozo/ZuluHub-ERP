import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Por qué un correo no salió, como lo entrega el servidor. */
export type CausaDeNoEnviado =
  | "PEDIDO_ANULADO"
  | "PROVEEDOR_DE_CORREO"
  | "SE_REINTENTA"
  | "ARCHIVOS"
  | "FACTURA_ANULADA"
  | "DEUDA_CAMBIADA"
  | "SIN_DATOS";

/** Los textos de «Pedidos de pago» (lista y detalle). Los de anular son los de la factura. */
export type TextosDePedidos = Readonly<{
  titulo: string;
  proveedor: string;
  total: string;
  nota: string;
  motivo: string;
  anular: string;
  anulado: string;
  enviado: string;
  sinEnviar: string;
  noSePudoEnviar: string;
  porOtroMedio: string;
  pendienteDeEnviar: string;
  noVaPorCorreo: string;
  marcarPorOtroMedio: string;
  descargar: string;
  actualizarElImporte: string;
  noLlego: string;
  reenviar: string;
  enviarDatos: string;
  elegirDestinatario: string;
  paraResolver: string;
  causas: Readonly<Record<CausaDeNoEnviado, string>>;
  cerrado: string;
  cerrarPedido: string;
  cancelar: string;
  cerrarHoja: string;
  sinResultados: string;
  respuestas: string;
  /** Con los marcadores `{pagado}` y `{pendiente}`. */
  pagadoPendiente: string;
  /** Con los marcadores `{n}` y `{total}`. */
  pagadas: string;
}>;

export function textosDePedidos(): TextosDePedidos {
  return {
    titulo: texto({}, "roles.accion.pedidos_de_pago.ver"),
    proveedor: texto({}, "compras.compra.proveedor"),
    total: texto({}, "ventas.venta.total"),
    nota: texto({}, "clientes.formulario.nota"),
    motivo: texto({}, "ventas.ticket.motivo"),
    anular: texto({}, "ventas.ticket.anular"),
    anulado: texto({}, "caja.estado.anulado"),
    enviado: texto({}, "presupuestos.estado.enviado"),
    sinEnviar: texto({}, "compras.pedidos_de_pago.sin_enviar"),
    noSePudoEnviar: texto({}, "compras.pedidos_de_pago.no_se_pudo_enviar"),
    porOtroMedio: texto({}, "compras.pedidos_de_pago.por_otro_medio"),
    pendienteDeEnviar: texto({}, "fiscal.pantalla.estado_pendiente"),
    noVaPorCorreo: texto({}, "compras.pedidos_de_pago.no_va_por_correo"),
    marcarPorOtroMedio: texto({}, "compras.pedidos_de_pago.marcar_por_otro_medio"),
    descargar: texto({}, "compras.adjuntos.descargar"),
    actualizarElImporte: texto({}, "compras.pedidos_de_pago.actualizar_el_importe"),
    causas: {
      PEDIDO_ANULADO: texto({}, "compras.pedidos_de_pago.causa_pedido_anulado"),
      PROVEEDOR_DE_CORREO: texto({}, "compras.pedidos_de_pago.causa_proveedor_de_correo"),
      SE_REINTENTA: texto({}, "compras.pedidos_de_pago.causa_se_reintenta"),
      ARCHIVOS: texto({}, "compras.pedidos_de_pago.causa_archivos"),
      FACTURA_ANULADA: texto({}, "compras.pedidos_de_pago.causa_factura_anulada"),
      DEUDA_CAMBIADA: texto({}, "compras.pedidos_de_pago.causa_deuda_cambiada"),
      SIN_DATOS: texto({}, "compras.cuentas.pendiente"),
    },
    noLlego: texto({}, "compras.cuentas.no_llego"),
    reenviar: texto({}, "compras.cuentas.reenviar"),
    enviarDatos: texto({}, "compras.cuentas.enviar_los_datos"),
    elegirDestinatario: texto({}, "roles.accion.pedidos_de_pago.configurar"),
    paraResolver: texto({}, "compras.cuentas.para_resolver"),
    cerrado: texto({}, "ventas.servicio.cerrado"),
    cerrarPedido: texto({}, "compras.pedidos_de_pago.cerrar"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrarHoja: texto({}, "vidriera.producto.cerrar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    respuestas: texto({}, "compras.pedidos_de_pago.respuestas_titulo"),
    pagadoPendiente: texto({}, "compras.pedidos_de_pago.pagado_pendiente"),
    pagadas: texto({}, "compras.pedidos_de_pago.pagadas"),
  };
}
