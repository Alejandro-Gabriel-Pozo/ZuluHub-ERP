import { armarAbrirCuenta } from "./abrir-cuenta";
import { armarAbrirServicio } from "./abrir-servicio";
import { armarAgregarLinea } from "./agregar-linea";
import { armarAgregarLineaDeConjunto } from "./agregar-linea-de-conjunto";
import { armarAnularCuenta } from "./anular-cuenta";
import { armarAnularLinea } from "./anular-linea";
import { armarAnularTicket } from "./anular-ticket";
import { armarCerrarCuenta } from "./cerrar-cuenta";
import { armarCerrarServicio } from "./cerrar-servicio";
import { armarCobrar } from "./cobrar";
import { armarEmitirComprobanteDeTicket } from "./emitir-comprobante-de-ticket";
import type { DependenciasDeVentas } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarVenderACuenta, armarVenderALaHabitacion } from "./vender-a-cuenta";
import { armarVenderYCobrar } from "./vender-y-cobrar";

/**
 * Los casos de uso de ventas (E4 fase A), listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que
 * declara `DECLARACIONES`: uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeVentas(dependencias: DependenciasDeVentas) {
  return {
    abrirCuenta: armarAbrirCuenta(dependencias),
    agregarLinea: armarAgregarLinea(dependencias),
    agregarLineaDeConjunto: armarAgregarLineaDeConjunto(dependencias),
    anularLinea: armarAnularLinea(dependencias),
    anularCuenta: armarAnularCuenta(dependencias),
    cerrarCuenta: armarCerrarCuenta(dependencias),
    anularTicket: armarAnularTicket(dependencias),
    cobrar: armarCobrar(dependencias),
    emitirComprobanteDeTicket: armarEmitirComprobanteDeTicket(dependencias),
    venderYCobrar: armarVenderYCobrar(dependencias),
    venderACuenta: armarVenderACuenta(dependencias),
    venderALaHabitacion: armarVenderALaHabitacion(dependencias),
    abrirServicio: armarAbrirServicio(dependencias),
    cerrarServicio: armarCerrarServicio(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeVentas = ReturnType<typeof crearCasosDeUsoDeVentas>;
