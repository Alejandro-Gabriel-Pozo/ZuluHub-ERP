import { z } from "zod";
import type { ImporteJson } from "../primitivas/dinero/importe";
import { confirmacionDeEfectivoNegativo } from "./errores-de-caja";
import { ARS } from "../primitivas/dinero/moneda";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de las acciones de DEVOLVER lo cobrado de un ticket y de ANULAR esa devolución (hoja «Devolver» de la ficha del ticket): de lo que manda el navegador a lo que reciben los
 * casos de uso de caja. Misma regla que `entradas-de-sesion-de-caja.ts`: la empresa, la persona, la sucursal y LA CAJA no se leen del pedido (las pone el servidor); el esquema es estricto
 * (una clave que no declara rechaza el pedido entero). Acá solo se dice si el dato tiene la FORMA pedida; el tope, el motivo, los medios y el negocio los decide el dominio de caja y la base,
 * dentro de la transacción. Dinero: texto decimal sin signo (la moneda la fija esta capa, nunca el navegador). La clave de idempotencia la genera la pantalla al abrir la hoja y se repite en cada reintento.
 * Previene: confiar en una caja, una sucursal o una moneda del navegador, y un signo mal puesto que invierta una devolución.
 */

export const montoDeLaPantalla = decimal.regex(/^[0-9]+(\.[0-9]+)?$/);

/** Una devolución lleva de 1 a 10 líneas (el dominio rechaza el resto); esta cota solo evita un pedido desmesurado. */
const MAXIMO_DE_LINEAS_DECLARADAS = 100;

const formaDeLaHoja = z.strictObject({ cobranzaId: identificador });
const formaDeDevolver = z.strictObject({
  claveIdempotencia: identificador,
  cobranzaId: identificador,
  lineas: z
    .array(
      z.strictObject({
        medioDePagoId: identificador,
        cuentaDeCobroId: identificador.nullable(),
        importe: montoDeLaPantalla,
      }),
    )
    .max(MAXIMO_DE_LINEAS_DECLARADAS),
  motivo: texto,
  /** C2: pedir la excepción «sin nota de crédito». Si falta es `false`; el permiso lo exige el caso de uso, no esta capa. */
  sinNotaDeCredito: z.boolean().optional(),
  /** C10: la persona tocó «Registrar igual» en el aviso de la caja en negativo. */
  confirmaEfectivoNegativo: z.boolean().optional(),
});
const formaDeAnular = z.strictObject({
  claveIdempotencia: identificador,
  devolucionId: identificador,
  motivo: texto,
});

export type EntradaWebDeLaHojaDeDevolver = Readonly<{ cobranzaId: string }>;
export type EntradaWebDeDevolver = Readonly<{
  claveDeIdempotencia: string;
  cobranzaId: string;
  lineas: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    importe: ImporteJson;
  }>[];
  motivo: string;
  sinNotaDeCredito?: boolean;
  confirmaciones?: readonly string[];
}>;
export type EntradaWebDeAnularDevolucion = Readonly<{
  claveDeIdempotencia: string;
  devolucionId: string;
  motivo: string;
}>;

export function entradaDeLaHojaDeDevolver(
  crudo: unknown,
): Resultado<EntradaWebDeLaHojaDeDevolver, ErrorDeEntrada> {
  const forma = leer(formaDeLaHoja, crudo);
  return forma.ok ? ok({ cobranzaId: forma.valor.cobranzaId }) : forma;
}

export function entradaDeDevolver(crudo: unknown): Resultado<EntradaWebDeDevolver, ErrorDeEntrada> {
  const forma = leer(formaDeDevolver, crudo);
  if (!forma.ok) return forma;
  const { claveIdempotencia, cobranzaId, lineas, motivo, sinNotaDeCredito } = forma.valor;
  const { confirmaEfectivoNegativo } = forma.valor;
  return ok({
    claveDeIdempotencia: claveIdempotencia,
    cobranzaId,
    lineas: lineas.map((l) => ({
      medioDePagoId: l.medioDePagoId,
      cuentaDeCobroId: l.cuentaDeCobroId,
      importe: { moneda: ARS, monto: l.importe },
    })),
    motivo,
    ...(sinNotaDeCredito === true ? { sinNotaDeCredito: true } : {}),
    ...confirmacionDeEfectivoNegativo(confirmaEfectivoNegativo),
  });
}

export function entradaDeAnularDevolucion(
  crudo: unknown,
): Resultado<EntradaWebDeAnularDevolucion, ErrorDeEntrada> {
  const forma = leer(formaDeAnular, crudo);
  return forma.ok
    ? ok({
        claveDeIdempotencia: forma.valor.claveIdempotencia,
        devolucionId: forma.valor.devolucionId,
        motivo: forma.valor.motivo,
      })
    : forma;
}
