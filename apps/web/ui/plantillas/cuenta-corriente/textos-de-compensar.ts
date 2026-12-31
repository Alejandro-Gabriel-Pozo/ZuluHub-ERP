import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Todos son CADENAS: la página (servidor) los pasa al componente de cliente, y una función en el medio rompe la pantalla en el navegador.
 * Los textos de «Compensar cuentas» ya resueltos (D, DEC-CCL-023). Los propios salen de `cuenta_corriente.compensar.*`; el resto reutiliza claves que ya existían (movimiento, pendiente, vencida,
 * motivo, «Anular», «Anulado», ver la cuenta, Salón, Mostrador y, para el resultado a la vista (DEC-CCL-028), Cliente, Factura, Total, Resultado, Saldo actual y Saldo después).
 */
export type TextosDeCompensar = Readonly<{
  titulo: string;
  nosDebe: string;
  leDebemos: string;
  importe: string;
  referencia: string;
  compensar: string;
  ladosDesiguales: string;
  hechas: string;
  movimiento: string;
  pendiente: string;
  motivo: string;
  anular: string;
  anulado: string;
  verCuenta: string;
  salon: string;
  mostrador: string;
  cliente: string;
  factura: string;
  total: string;
  resultado: string;
  saldoActual: string;
  saldoDespues: string;
  facturar: string;
  verComprobante: string;
}>;

export function textosDeCompensar(): TextosDeCompensar {
  return {
    titulo: texto({}, "cuenta_corriente.compensar.titulo"),
    nosDebe: texto({}, "cuenta_corriente.compensar.nos_debe"),
    leDebemos: texto({}, "cuenta_corriente.compensar.le_debemos"),
    importe: texto({}, "cuenta_corriente.compensar.importe"),
    referencia: texto({}, "cuenta_corriente.compensar.referencia"),
    compensar: texto({}, "cuenta_corriente.compensar.compensar"),
    ladosDesiguales: texto({}, "cuenta_corriente.compensar.lados_desiguales"),
    hechas: texto({}, "cuenta_corriente.compensar.hechas"),
    movimiento: texto({}, "cuenta_corriente.movimiento.movimiento"),
    pendiente: texto({}, "cuenta_corriente.cobro_a_cuenta.pendiente"),
    motivo: texto({}, "cuenta_corriente.cobro_a_cuenta.motivo"),
    anular: texto({}, "ventas.ticket.anular"),
    anulado: texto({}, "ventas.ticket.anulado"),
    verCuenta: texto({}, "cuenta_corriente.cobro.ver_cuenta"),
    salon: texto({}, "salon.texto.grupo_salon"),
    mostrador: texto({}, "navegacion.grupo.mostrador"),
    cliente: texto({}, "fiscal.pantalla.rotulo_cliente"),
    factura: texto({}, "fiscal.pantalla.tipo_factura"),
    total: texto({}, "ventas.venta.total"),
    resultado: texto({}, "ventas.cobro.resultado"),
    saldoActual: texto({}, "cuenta_corriente.vender.saldo_actual"),
    saldoDespues: texto({}, "cuenta_corriente.vender.saldo_despues"),
    facturar: texto({}, "cuenta_corriente.compensar.facturar"),
    verComprobante: texto({}, "cuenta_corriente.compensar.ver_comprobante"),
  };
}
