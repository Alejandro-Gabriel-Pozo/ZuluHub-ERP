import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Compensar cuentas» ya resueltos (D, DEC-CCL-023). Los propios salen de `cuenta_corriente.compensar.*`; el resto reutiliza claves que ya existían (movimiento, pendiente, vencida,
 * motivo, «Anular», «Anulado», ver la cuenta, Salón y Mostrador).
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
  valorDelTicket: (numero: string, canal: string, fecha: string) => string;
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
    valorDelTicket: (n, canal, fecha) =>
      texto({}, "cuenta_corriente.cobro.ticket_valor", { n, canal, fecha }),
  };
}
