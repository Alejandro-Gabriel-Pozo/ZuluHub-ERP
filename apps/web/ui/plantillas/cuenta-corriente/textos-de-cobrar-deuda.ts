import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Cobrar deuda» ya resueltos (DEC-CCL-032). Los propios salen de `cuenta_corriente.cobrar_deuda.*`; el resto reutiliza claves que ya existían. Todos son cadenas: la página (servidor)
 * los pasa al componente de cliente. El único que lleva un dato se arma con `topeDeLaDeuda`.
 */
export type TextosDeCobrarDeuda = Readonly<{
  titulo: string;
  buscar: string;
  botonBuscar: string;
  sinResultados: string;
  cliente: string;
  total: string;
  falta: string;
  quePaga: string;
  otraSucursal: string;
  saldoAFavor: string;
  movimiento: string;
  caja: string;
  sinCaja: string;
  vuelto: string;
  registrado: string;
  cancelar: string;
  salon: string;
  mostrador: string;
  factura: string;
  reparto: string;
  seImputa: string;
}>;

export function textosDeCobrarDeuda(): TextosDeCobrarDeuda {
  return {
    titulo: texto({}, "cuenta_corriente.cobrar_deuda.titulo"),
    buscar: texto({}, "cuenta_corriente.cobrar_deuda.buscar"),
    botonBuscar: texto({}, "catalogo.lista.buscar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    cliente: texto({}, "fiscal.pantalla.rotulo_cliente"),
    total: texto({}, "cuenta_corriente.cobrar_deuda.total"),
    falta: texto({}, "cuenta_corriente.cobrar_deuda.falta"),
    quePaga: texto({}, "cuenta_corriente.cobrar_deuda.que_paga"),
    otraSucursal: texto({}, "cuenta_corriente.cobrar_deuda.otra_sucursal"),
    saldoAFavor: texto({}, "cuenta_corriente.cobrar_deuda.saldo_a_favor"),
    movimiento: texto({}, "cuenta_corriente.movimiento.movimiento"),
    caja: texto({}, "cuenta_corriente.cobro.caja"),
    sinCaja: texto({}, "cuenta_corriente.cobro.sin_caja"),
    vuelto: texto({}, "ventas.cobro.vuelto"),
    registrado: texto({}, "cuenta_corriente.cobro_a_cuenta.registrado"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    salon: texto({}, "salon.texto.grupo_salon"),
    mostrador: texto({}, "navegacion.grupo.mostrador"),
    factura: texto({}, "fiscal.pantalla.tipo_factura"),
    reparto: texto({}, "cuenta_corriente.cobro_a_cuenta.reparto"),
    seImputa: texto({}, "cuenta_corriente.cobro_a_cuenta.se_imputa"),
  };
}

/** «No podés cobrar más de lo que debe: $ 1.600,00.» */
export const topeDeLaDeuda = (importe: string): string =>
  texto({}, "cuenta_corriente.cobrar_deuda.tope", { importe });
