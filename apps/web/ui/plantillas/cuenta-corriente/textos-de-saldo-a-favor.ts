import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Aplicar saldo a favor» y «Anular cobranza a cuenta» ya resueltos (T1b-2b, DEC-CCL-016). Los propios salen de `cuenta_corriente.saldo_a_favor.*` y `cuenta_corriente.cobro_a_cuenta.*`;
 * el resto reutiliza claves que ya existían (saldo a favor, movimiento, ver la cuenta, «Anulado», Salón y Mostrador).
 */
export type TextosDeSaldoAFavor = Readonly<{
  aplicarTitulo: string;
  saldoAFavor: string;
  deuda: string;
  importe: string;
  aplicar: string;
  deshacer: string;
  aplicado: string;
  movimiento: string;
  anularTitulo: string;
  motivo: string;
  anular: string;
  anulado: string;
  verCuenta: string;
  sinElegir: string;
  salon: string;
  mostrador: string;
  sena: string;
  factura: string;
  motivoDeLaSena: string;
  sinVuelta: string;
  conNota: string;
  cancelar: string;
  cerrar: string;
}>;

export function textosDeSaldoAFavor(): TextosDeSaldoAFavor {
  return {
    aplicarTitulo: texto({}, "cuenta_corriente.saldo_a_favor.aplicar_titulo"),
    saldoAFavor: texto({}, "compras.cuenta.saldo_a_favor"),
    deuda: texto({}, "cuenta_corriente.saldo_a_favor.deuda"),
    importe: texto({}, "cuenta_corriente.saldo_a_favor.importe"),
    aplicar: texto({}, "cuenta_corriente.saldo_a_favor.aplicar"),
    deshacer: texto({}, "cuenta_corriente.saldo_a_favor.deshacer"),
    aplicado: texto({}, "cuenta_corriente.movimiento.saldo_a_favor_aplicado"),
    movimiento: texto({}, "cuenta_corriente.movimiento.movimiento"),
    anularTitulo: texto({}, "cuenta_corriente.cobro_a_cuenta.anular_titulo"),
    motivo: texto({}, "cuenta_corriente.cobro_a_cuenta.motivo"),
    anular: texto({}, "cuenta_corriente.cobro_a_cuenta.anular"),
    anulado: texto({}, "ventas.ticket.anulado"),
    verCuenta: texto({}, "cuenta_corriente.cobro.ver_cuenta"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    salon: texto({}, "salon.texto.grupo_salon"),
    mostrador: texto({}, "navegacion.grupo.mostrador"),
    sena: texto({}, "cuenta_corriente.sena_aplicada.nombre"),
    factura: texto({}, "fiscal.pantalla.tipo_factura"),
    motivoDeLaSena: texto({}, "fiscal.pantalla.anular_motivo"),
    sinVuelta: texto({}, "cuenta_corriente.sena_aplicada.sin_vuelta"),
    conNota: texto({}, "cuenta_corriente.sena_aplicada.con_nota"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "salon.texto.escritorio_cerrar"),
  };
}
