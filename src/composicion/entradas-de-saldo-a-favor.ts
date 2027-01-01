import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Aplicar saldo a favor», «Deshacer» y «Anular cobranza a cuenta» (T1b-2b): de lo que manda el navegador a la entrada de los casos de uso. Esquemas estrictos (lista de permitidos):
 * una clave que no declara (un crédito al aplicar, un importe al deshacer, una sucursal) rechaza el pedido entero. Al aplicar viaja el MONTO en texto decimal (la moneda la pone el servidor) y el
 * crédito que ELIGIÓ a mano quien cobra (DEC-CCL-017; el servidor valida que sea de ese cliente y alcance); al deshacer no viaja importe (lo lee el servidor). Qué motivo es válido lo decide el dominio.
 */

const formaDeAplicar = z.strictObject({
  claveIdempotencia: texto,
  clienteId: identificador,
  creditoId: identificador,
  cargoId: identificador,
  monto: decimal,
});

export function entradaDeAplicarSaldoAFavor(crudo: unknown): Resultado<
  Readonly<{
    claveIdempotencia: string;
    clienteId: string;
    creditoId: string;
    cargoId: string;
    monto: string;
  }>,
  ErrorDeEntrada
> {
  return leer(formaDeAplicar, crudo);
}

const formaDeDeshacer = z.strictObject({
  claveIdempotencia: texto,
  clienteId: identificador,
  creditoId: identificador,
  cargoId: identificador,
});

export function entradaDeDeshacerAplicacion(
  crudo: unknown,
): Resultado<
  Readonly<{ claveIdempotencia: string; clienteId: string; creditoId: string; cargoId: string }>,
  ErrorDeEntrada
> {
  return leer(formaDeDeshacer, crudo);
}

const formaDeDeshacerSena = z.strictObject({
  claveIdempotencia: texto,
  senaId: identificador,
  cargoId: identificador,
  monto: decimal,
  motivo: texto,
});

/** «Deshacer» una seña: el monto es el que la pantalla mostró (si cambió, el servidor rechaza). */
export function entradaDeDeshacerSena(crudo: unknown): Resultado<
  Readonly<{
    claveIdempotencia: string;
    senaId: string;
    cargoId: string;
    monto: string;
    motivo: string;
  }>,
  ErrorDeEntrada
> {
  return leer(formaDeDeshacerSena, crudo);
}

const formaDeAnular = z.strictObject({
  claveIdempotencia: texto,
  ingresoId: identificador,
  motivo: texto,
});

export function entradaDeAnularCobranzaACuenta(
  crudo: unknown,
): Resultado<
  Readonly<{ claveIdempotencia: string; ingresoId: string; motivo: string }>,
  ErrorDeEntrada
> {
  return leer(formaDeAnular, crudo);
}
