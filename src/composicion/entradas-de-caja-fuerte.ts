import { z } from "zod";
import { ARS } from "../primitivas/dinero/moneda";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";
import type { ImporteJson } from "../primitivas/dinero/importe";

/**
 * La frontera de las acciones de la pantalla «Caja fuerte» (E1b-1): de lo que manda el navegador a lo que reciben los casos de uso. La empresa, la persona y la sucursal NO se leen del pedido. El
 * dinero llega como texto decimal SIN signo y la moneda la pone esta capa; el sentido del traspaso es una elección cerrada, no un signo. Qué importe o motivo valen lo decide el dominio.
 */

const montoDeLaPantalla = decimal.regex(/^[0-9]+(\.[0-9]+)?$/);
const enPesos = (monto: string): ImporteJson => ({ monto, moneda: ARS });

const formaDeAlta = z.object({ nombre: texto });
const formaDeSaldoInicial = z.object({
  claveDeIdempotencia: identificador,
  cajaFuerteId: identificador,
  importe: montoDeLaPantalla,
  motivo: texto,
});
const formaDeTraspaso = z.object({
  claveDeIdempotencia: identificador,
  cajaFuerteId: identificador,
  cajaId: identificador,
  sentido: z.enum(["A_LA_FUERTE", "A_LA_CAJA"]),
  importe: montoDeLaPantalla,
  motivo: texto,
});

export function entradaDeCajaFuerteNueva(
  crudo: unknown,
): Resultado<Readonly<{ nombre: string }>, ErrorDeEntrada> {
  const leido = leer(formaDeAlta, crudo);
  return leido.ok ? ok(leido.valor) : leido;
}

export function entradaDeSaldoInicial(crudo: unknown): Resultado<
  Readonly<{
    claveDeIdempotencia: string;
    cajaFuerteId: string;
    importe: ImporteJson;
    motivo: string;
  }>,
  ErrorDeEntrada
> {
  const leido = leer(formaDeSaldoInicial, crudo);
  return leido.ok ? ok({ ...leido.valor, importe: enPesos(leido.valor.importe) }) : leido;
}

export function entradaDeTraspasoDeCajaFuerte(crudo: unknown): Resultado<
  Readonly<{
    claveDeIdempotencia: string;
    cajaFuerteId: string;
    cajaId: string;
    sentido: "A_LA_FUERTE" | "A_LA_CAJA";
    importe: ImporteJson;
    motivo: string;
  }>,
  ErrorDeEntrada
> {
  const leido = leer(formaDeTraspaso, crudo);
  return leido.ok ? ok({ ...leido.valor, importe: enPesos(leido.valor.importe) }) : leido;
}

const formaDeConteo = z.object({
  claveDeIdempotencia: identificador,
  cajaFuerteId: identificador,
  contado: montoDeLaPantalla,
  /** El saldo que la pantalla mostraba: el servidor lo compara y, si cambió, no asienta nada. */
  saldoVisto: montoDeLaPantalla,
  motivo: texto,
});
const formaDeAnulacion = z.object({ movimientoId: identificador, motivo: texto });

export function entradaDeConteo(crudo: unknown): Resultado<
  Readonly<{
    claveDeIdempotencia: string;
    cajaFuerteId: string;
    contado: ImporteJson;
    saldoVisto: ImporteJson;
    motivo: string | null;
  }>,
  ErrorDeEntrada
> {
  const leido = leer(formaDeConteo, crudo);
  if (!leido.ok) return leido;
  const { contado, saldoVisto, motivo, ...resto } = leido.valor;
  return ok({
    ...resto,
    contado: enPesos(contado),
    saldoVisto: enPesos(saldoVisto),
    motivo: motivo.trim() === "" ? null : motivo,
  });
}

export function entradaDeAnulacionDeTraspaso(
  crudo: unknown,
): Resultado<Readonly<{ movimientoId: string; motivo: string }>, ErrorDeEntrada> {
  return leer(formaDeAnulacion, crudo);
}
