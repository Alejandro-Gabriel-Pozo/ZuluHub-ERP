import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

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
  cerrado: string;
  cerrarPedido: string;
  avisoDeCerrar: string;
  cancelar: string;
  cerrarHoja: string;
  sinResultados: string;
  respuestas: string;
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
    cerrado: texto({}, "ventas.servicio.cerrado"),
    cerrarPedido: texto({}, "compras.pedidos_de_pago.cerrar"),
    avisoDeCerrar: texto({}, "compras.pedidos_de_pago.cerrar_aviso"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrarHoja: texto({}, "vidriera.producto.cerrar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    respuestas: texto({}, "compras.pedidos_de_pago.respuestas_titulo"),
  };
}
