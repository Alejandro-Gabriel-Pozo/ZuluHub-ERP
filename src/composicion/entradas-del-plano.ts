import { z } from "zod";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";
import { PALABRA } from "./entradas-de-mesas";

/**
 * La entrada de la pantalla «Armar el salón» (etapa 2 del plano vivo): del pedido que arma el editor a lo que acepta `guardarElPlano`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: de cada cambio solo se leen las claves que declara su esquema (`z.object` descarta el resto: no se puede mandar la empresa, la persona ni la sucursal, que fija el servidor) y la acción
 * es una de una lista cerrada. Acá se dice si el dato tiene la FORMA pedida (enteros chicos, identificadores, palabras en mayúscula, 1 a 100 cambios); si la figura entra en el salón, si el número es válido y si algo
 * se pisa lo decide el dominio dentro de la transacción. Los números viajan como números (el editor no usa un formulario).
 * Chequeo: `entradas-del-plano.test.ts`.
 */

/** Un entero chico y sin signo: una casilla, un largo, un número de mesa o una versión (cuántas hay lo decide el dominio). */
const CHICO = z.number().int().min(0).max(1000);
const MEDIDAS = { columna: CHICO, fila: CHICO, ancho: CHICO, alto: CHICO };

/** El tipo de figura: palabras en mayúscula y guion bajo (`FUERA_DEL_SALON`); cuáles existen lo decide el dominio. */
const FIGURA = z.string().regex(/^[A-Z_]{1,20}$/);

const CAMBIO = z.discriminatedUnion("accion", [
  z.object({
    accion: z.literal("CREAR"),
    figuraId: identificador,
    tipo: FIGURA,
    ...MEDIDAS,
  }),
  z.object({
    accion: z.literal("CAMBIAR"),
    figuraId: identificador,
    versionEsperada: CHICO,
    ...MEDIDAS,
  }),
  z.object({ accion: z.literal("QUITAR"), figuraId: identificador, versionEsperada: CHICO }),
  z.object({
    accion: z.literal("CREAR_MESA"),
    mesaId: identificador,
    numero: CHICO,
    forma: PALABRA,
    tamano: PALABRA,
    columna: CHICO,
    fila: CHICO,
  }),
  z.object({
    accion: z.literal("CAMBIAR_MESA"),
    mesaId: identificador,
    versionEsperada: CHICO,
    numero: CHICO,
    columna: CHICO,
    fila: CHICO,
  }),
  z.object({ accion: z.literal("QUITAR_MESA"), mesaId: identificador, versionEsperada: CHICO }),
]);

const FORMA_DEL_PEDIDO = z.object({ cambios: z.array(CAMBIO).min(1).max(100) });

export type CambioDelPedidoDelPlano = z.output<typeof CAMBIO>;
export type PedidoDeGuardarElPlano = Readonly<{ cambios: readonly CambioDelPedidoDelPlano[] }>;
export type ErrorDeEntradaDelPlano = "PEDIDO_INVALIDO";

export function leerElPedidoDeGuardarElPlano(
  crudo: unknown,
): Resultado<PedidoDeGuardarElPlano, ErrorDeEntradaDelPlano> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? ok({ cambios: forma.valor.cambios }) : err("PEDIDO_INVALIDO");
}
