import { z } from "zod";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Esa salida ya tiene factura» (Compras GS-MARCA): de lo que manda el navegador a lo que reciben `marcarSalidaConGasto` y `anularMarcaDeSalida`. Lista de permitidos (`strictObject`): solo la clave del envío, la
 * salida o la marca, el gasto y el motivo; la empresa, la persona, el importe y el estado NO se leen del pedido (los decide el servidor). Qué salida es candidata y cuándo se puede anular lo decide el caso de uso dentro de su transacción.
 * Previene: una marca con la empresa, la persona o el importe que diga el navegador. Chequeo: `entradas-de-salidas-de-un-gasto.test.ts`.
 */
const formaDeMarcar = z.strictObject({
  clave: identificador,
  salidaId: identificador,
  comprobanteId: identificador,
  motivo: texto,
});

export type EntradaWebDeMarcarSalida = Readonly<{
  clave: string;
  salidaId: string;
  comprobanteId: string;
  motivo: string;
}>;

export function entradaDeMarcarSalida(
  crudo: unknown,
): Resultado<EntradaWebDeMarcarSalida, ErrorDeEntrada> {
  const forma = leer(formaDeMarcar, crudo);
  if (!forma.ok) return forma;
  const m = forma.valor;
  return ok({
    clave: m.clave,
    salidaId: m.salidaId,
    comprobanteId: m.comprobanteId,
    motivo: m.motivo,
  });
}

const formaDeAnularLaMarca = z.strictObject({
  clave: identificador,
  marcaId: identificador,
  motivo: texto,
});

export type EntradaWebDeAnularMarca = Readonly<{ clave: string; marcaId: string; motivo: string }>;

export function entradaDeAnularMarca(
  crudo: unknown,
): Resultado<EntradaWebDeAnularMarca, ErrorDeEntrada> {
  const forma = leer(formaDeAnularLaMarca, crudo);
  if (!forma.ok) return forma;
  return ok({ clave: forma.valor.clave, marcaId: forma.valor.marcaId, motivo: forma.valor.motivo });
}
