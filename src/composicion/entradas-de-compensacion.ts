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
 * La frontera de «Compensar cuentas» (D): de lo que manda el navegador a la entrada de los casos de uso. Esquemas estrictos (lista de permitidos): una clave que no declara (una moneda, una sucursal,
 * un permiso) rechaza el pedido entero. Viaja la clave del pedido (la genera la pantalla al abrir el formulario y se repite en cada reintento), la parte, los importes en TEXTO decimal (la moneda la pone
 * el servidor) y los renglones elegidos de cada lado, como máximo `LINEAS_MAXIMAS_POR_LADO_DE_LA_FRONTERA` por lado (el dominio vuelve a acotar). Que los dos lados sumen lo mismo, que cada factura sea de la parte
 * y tenga saldo, y los permisos los valida SIEMPRE el servidor (`compensarCuentas`): lo que la pantalla apaga es solo comodidad.
 */
const LINEAS_MAXIMAS_POR_LADO_DE_LA_FRONTERA = 50;

const linea = z.strictObject({ cargoId: identificador, monto: decimal });

const formaDeCompensar = z.strictObject({
  claveIdempotencia: identificador,
  parteId: identificador,
  monto: decimal,
  referencia: z.string().max(1000).nullable(),
  aCobrar: z.array(linea).max(LINEAS_MAXIMAS_POR_LADO_DE_LA_FRONTERA),
  aPagar: z.array(linea).max(LINEAS_MAXIMAS_POR_LADO_DE_LA_FRONTERA),
});

export type EntradaWebDeCompensar = Readonly<{
  claveIdempotencia: string;
  parteId: string;
  monto: string;
  referencia: string | null;
  aCobrar: readonly Readonly<{ cargoId: string; monto: string }>[];
  aPagar: readonly Readonly<{ cargoId: string; monto: string }>[];
}>;

export function entradaDeCompensar(
  crudo: unknown,
): Resultado<EntradaWebDeCompensar, ErrorDeEntrada> {
  return leer(formaDeCompensar, crudo);
}

const formaDeAnular = z.strictObject({
  claveIdempotencia: identificador,
  parteId: identificador,
  compensacionId: identificador,
  motivo: texto,
});

export function entradaDeAnularCompensacion(crudo: unknown): Resultado<
  Readonly<{
    claveIdempotencia: string;
    parteId: string;
    compensacionId: string;
    motivo: string;
  }>,
  ErrorDeEntrada
> {
  return leer(formaDeAnular, crudo);
}

const formaDeLaHoja = z.strictObject({ parteId: identificador });

export function entradaDeLaHojaDeCompensacion(
  crudo: unknown,
): Resultado<Readonly<{ parteId: string }>, ErrorDeEntrada> {
  return leer(formaDeLaHoja, crudo);
}
