import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Cobrar a cuenta» ya resueltos (T1b-2a, DEC-CCL-016). Los propios salen de `cuenta_corriente.cobro_a_cuenta.*`; el resto reutiliza claves que ya existían (la ficha, cobrar un ticket y
 * el mostrador). Lo que lleva datos (`Cobrar {importe}`, la caja, el ticket) lo resuelven las funciones de `textos-de-cobrar-a-cuenta.ts`: ningún texto se arma a mano.
 */
export type TextosDeCobranzaACuenta = Readonly<{
  titulo: string;
  cliente: string;
  saldo: string;
  saldoAFavor: string;
  creditoDisponible: string;
  caja: string;
  sinCaja: string;
  reparto: string;
  movimiento: string;
  venciaEl: string;
  pendiente: string;
  seImputa: string;
  quedaAFavor: string;
  registrado: string;
  verCuenta: string;
  cancelar: string;
  salon: string;
  mostrador: string;
}>;

export function textosDeCobranzaACuenta(): TextosDeCobranzaACuenta {
  return {
    titulo: texto({}, "cuenta_corriente.cobro_a_cuenta.titulo"),
    cliente: texto({}, "fiscal.pantalla.rotulo_cliente"),
    saldo: texto({}, "cuenta_corriente.lista.saldo"),
    saldoAFavor: texto({}, "compras.cuenta.saldo_a_favor"),
    creditoDisponible: texto({}, "cuenta_corriente.credito_disponible"),
    caja: texto({}, "cuenta_corriente.cobro.caja"),
    sinCaja: texto({}, "cuenta_corriente.cobro.sin_caja"),
    reparto: texto({}, "cuenta_corriente.cobro_a_cuenta.reparto"),
    movimiento: texto({}, "cuenta_corriente.movimiento.movimiento"),
    venciaEl: texto({}, "cuenta_corriente.cobro.vencia_el"),
    pendiente: texto({}, "cuenta_corriente.cobro_a_cuenta.pendiente"),
    seImputa: texto({}, "cuenta_corriente.cobro_a_cuenta.se_imputa"),
    quedaAFavor: texto({}, "cuenta_corriente.cobro_a_cuenta.queda_a_favor"),
    registrado: texto({}, "cuenta_corriente.cobro_a_cuenta.registrado"),
    verCuenta: texto({}, "cuenta_corriente.cobro.ver_cuenta"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    salon: texto({}, "salon.texto.grupo_salon"),
    mostrador: texto({}, "navegacion.grupo.mostrador"),
  };
}
