import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { datosDelCobro } from "./entradas-de-cobrar";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Cobrar a cuenta» (T1b-2a): de lo que manda el navegador a la entrada de la cobranza a cuenta. La empresa, la persona y la SUCURSAL salen del servidor (la sucursal, de la barra,
 * validada contra el alcance); la caja la elige quien cobra y el caso de uso la valida. A diferencia de «Cobrar un ticket», acá el importe SÍ viaja (lo que el cliente entrega, por medio): es el
 * dato que se carga. Viaja solo el MONTO en texto decimal; la moneda la pone el servidor (ARS) y el dominio juzga el monto. Esquema estricto (lista de permitidos): una clave que no declara
 * rechaza el pedido entero. La clave de idempotencia la genera la pantalla al abrir el formulario y la repite en cada reintento.
 */

const formaDeLaVistaPrevia = z.strictObject({ clienteId: identificador, monto: decimal });

export type EntradaWebDeLaVistaPrevia = Readonly<{ clienteId: string; monto: string }>;

export function entradaDeLaVistaPreviaDeLaCobranza(
  crudo: unknown,
): Resultado<EntradaWebDeLaVistaPrevia, ErrorDeEntrada> {
  return leer(formaDeLaVistaPrevia, crudo);
}

const cobro = z.strictObject({
  medioDePagoId: identificador,
  cuentaDeCobroId: identificador.nullable(),
  monto: decimal,
  datos: datosDelCobro.optional(),
});

const formaDeCobrarACuentaDelCliente = z.strictObject({
  claveIdempotencia: texto,
  clienteId: identificador,
  cajaId: identificador,
  cobros: z.array(cobro),
});

export type EntradaWebDeCobrarACuentaDelCliente = Readonly<{
  claveIdempotencia: string;
  clienteId: string;
  cajaId: string;
  cobros: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    monto: string;
    datos?:
      | Readonly<{
          cupon?: string | undefined;
          ultimos4?: string | undefined;
          marcaDeTarjetaId?: string | undefined;
          cuotas?: number | undefined;
          dni?: string | undefined;
        }>
      | undefined;
  }>[];
}>;

export function entradaDeCobrarACuentaDelCliente(
  crudo: unknown,
): Resultado<EntradaWebDeCobrarACuentaDelCliente, ErrorDeEntrada> {
  return leer(formaDeCobrarACuentaDelCliente, crudo);
}

const formaDeCobrarDeuda = formaDeCobrarACuentaDelCliente.extend({
  /** Las deudas marcadas, en orden; el tope y la repetición los juzga el caso de uso. */
  primero: z.array(identificador).optional(),
  /** El reparto que se mostró antes de confirmar: el servidor lo compara con el que va a escribir. */
  esperado: z.array(z.strictObject({ cargoId: identificador, monto: decimal })),
});

export type EntradaWebDeCobrarDeuda = EntradaWebDeCobrarACuentaDelCliente &
  Readonly<{
    primero?: readonly string[] | undefined;
    esperado: readonly Readonly<{ cargoId: string; monto: string }>[];
  }>;

export function entradaDeCobrarDeuda(
  crudo: unknown,
): Resultado<EntradaWebDeCobrarDeuda, ErrorDeEntrada> {
  return leer(formaDeCobrarDeuda, crudo);
}

const formaDeLaVistaPreviaDeCobrarDeuda = z.strictObject({
  clienteId: identificador,
  monto: decimal,
  primero: z.array(identificador).optional(),
});

export function entradaDeLaVistaPreviaDeCobrarDeuda(
  crudo: unknown,
): Resultado<
  Readonly<{ clienteId: string; monto: string; primero?: readonly string[] | undefined }>,
  ErrorDeEntrada
> {
  return leer(formaDeLaVistaPreviaDeCobrarDeuda, crudo);
}

const formaDeBuscarElCobro = z.strictObject({ claveIdempotencia: texto, clienteId: identificador });

export function entradaDeBuscarElCobro(
  crudo: unknown,
): Resultado<Readonly<{ claveIdempotencia: string; clienteId: string }>, ErrorDeEntrada> {
  return leer(formaDeBuscarElCobro, crudo);
}

const formaDeCobroReciente = z.strictObject({ clienteId: identificador });

export function entradaDeCobroReciente(
  crudo: unknown,
): Resultado<Readonly<{ clienteId: string }>, ErrorDeEntrada> {
  return leer(formaDeCobroReciente, crudo);
}
