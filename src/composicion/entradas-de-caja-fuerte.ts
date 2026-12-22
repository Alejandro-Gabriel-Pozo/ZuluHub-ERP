import { z } from "zod";
import { ARS } from "../primitivas/dinero/moneda";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion";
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
