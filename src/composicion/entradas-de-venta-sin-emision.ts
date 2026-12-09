import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { entero, identificador, leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion";

/**
 * La frontera de las pantallas de configuración de «Comprobantes de venta cargados» (CVC-3a): de lo que manda el navegador a lo que reciben los casos de uso de los puntos de venta externos y de los conceptos.
 * Lista de permitidos: solo se toman las claves declaradas (`strictObject`); cualquier otra (`empresaId`, `creadoPor`, `estado`, `activo`, …) hace inválido el pedido y no llega. La empresa y quién actúa los pone
 * el servidor. De las listas solo sale si se piden los desactivados. Acá solo la forma; que el número, el tipo, la alícuota o el nombre sean válidos para el negocio lo decide el caso de uso, dentro de la transacción.
 * Previene: que el navegador fije a qué empresa pertenece un punto o un concepto, a nombre de quién se crea, o desactive con una versión inventada. Chequeo: `entradas-de-venta-sin-emision.test.ts`.
 */

export type EntradaWebDeAltaDePunto = Readonly<{
  clave: string;
  emisorId: string;
  sucursalId: string;
  numero: number;
  numerosIniciales: readonly Readonly<{ tipo: string; numero: number }>[];
}>;
export type EntradaWebDeCambiarEstadoDePunto = Readonly<{
  puntoId: string;
  versionEsperada: number;
}>;
export type EntradaWebDeCorregirNumeroInicial = Readonly<{
  puntoId: string;
  tipo: string;
  numero: number;
}>;
export type EntradaWebDeCrearConcepto = Readonly<{
  clave: string;
  nombre: string;
  alicuotaPorDefecto: string;
}>;
export type EntradaWebDeDesactivarConcepto = Readonly<{
  conceptoId: string;
  versionEsperada: number;
}>;
export type EntradaWebDeLista = Readonly<{ incluirDesactivados?: boolean | undefined }>;

/** Los tipos de comprobante son pocos (nueve): el límite de la lista acota el pedido; cuáles son válidos lo decide el caso de uso. */
const MAXIMO_DE_NUMEROS_INICIALES = 9;

const tipo = z.string().max(40);
const formaDeAlta = z.strictObject({
  clave: z.string().max(128),
  emisorId: identificador,
  sucursalId: identificador,
  numero: entero,
  numerosIniciales: z
    .array(z.strictObject({ tipo, numero: entero }))
    .max(MAXIMO_DE_NUMEROS_INICIALES),
});
const formaDeCambiarEstado = z.strictObject({ puntoId: identificador, versionEsperada: entero });
const formaDeCorregirInicial = z.strictObject({ puntoId: identificador, tipo, numero: entero });
const formaDeCrearConcepto = z.strictObject({
  clave: z.string().max(128),
  nombre: texto,
  alicuotaPorDefecto: z.string().max(20),
});
const formaDeDesactivarConcepto = z.strictObject({
  conceptoId: identificador,
  versionEsperada: entero,
});
const formaDeLista = z.strictObject({ incluirDesactivados: z.boolean().optional() });

export function entradaDeAltaDePunto(
  crudo: unknown,
): Resultado<EntradaWebDeAltaDePunto, ErrorDeEntrada> {
  return leer(formaDeAlta, crudo);
}
export function entradaDeCambiarEstadoDePunto(
  crudo: unknown,
): Resultado<EntradaWebDeCambiarEstadoDePunto, ErrorDeEntrada> {
  return leer(formaDeCambiarEstado, crudo);
}
export function entradaDeCorregirNumeroInicial(
  crudo: unknown,
): Resultado<EntradaWebDeCorregirNumeroInicial, ErrorDeEntrada> {
  return leer(formaDeCorregirInicial, crudo);
}
export function entradaDeCrearConcepto(
  crudo: unknown,
): Resultado<EntradaWebDeCrearConcepto, ErrorDeEntrada> {
  return leer(formaDeCrearConcepto, crudo);
}
export function entradaDeDesactivarConcepto(
  crudo: unknown,
): Resultado<EntradaWebDeDesactivarConcepto, ErrorDeEntrada> {
  return leer(formaDeDesactivarConcepto, crudo);
}
export function entradaDeLista(crudo: unknown): Resultado<EntradaWebDeLista, ErrorDeEntrada> {
  return leer(formaDeLista, crudo ?? {});
}
