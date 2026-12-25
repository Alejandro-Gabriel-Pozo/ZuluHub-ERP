import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Pedir el pago de facturas a Administración»: ninguno es nuevo. */
export type TextosDePedirPago = Readonly<{
  titulo: string;
  elegirFacturas: string;
  importeAPagar: string;
  pendiente: string;
  vence: string;
  nota: string;
  total: string;
  elegirDestinatario: string;
  sinResultados: string;
  cancelar: string;
  guardar: string;
  reintentar: string;
  verificando: string;
  noSePuedeEnviar: string;
}>;

export function textosDePedirPago(): TextosDePedirPago {
  return {
    titulo: texto({}, "roles.accion.pedidos_de_pago.enviar"),
    elegirFacturas: texto({}, "compras.cuenta.elegir_facturas"),
    importeAPagar: texto({}, "compras.notas.importe_a_pagar"),
    pendiente: texto({}, "compras.cuenta.pendiente"),
    vence: texto({}, "compras.control.vence"),
    nota: texto({}, "clientes.formulario.nota"),
    total: texto({}, "ventas.venta.total"),
    elegirDestinatario: texto({}, "roles.accion.pedidos_de_pago.configurar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    guardar: texto({}, "compras.ficha.enviar_pedido"),
    reintentar: texto({}, "estado.reintentar"),
    verificando: texto({}, "conexion.verificando"),
    noSePuedeEnviar: texto({}, "conexion.no_se_puede_enviar"),
  };
}
