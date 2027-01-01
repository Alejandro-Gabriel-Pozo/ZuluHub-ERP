import { z } from "zod";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de «Sale en la carta» de una promoción: de lo que arma la pantalla a lo que acepta `cambiarSaleEnLaCarta`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: del pedido solo se leen estas claves (`z.strictObject`: una de más lo rechaza entero). La empresa, la persona y el LOCAL no viajan: los pone el servidor (el local es el
 * elegido en este dispositivo, validado contra los que la persona puede elegir). `sale` es el ESTADO que se quiere (no alterna): por eso repetir el pedido es seguro (`yaEstaba` del caso de
 * uso). Previene: un pedido que alterna y el doble toque deshace lo hecho, o que el navegador dicte el local. Chequeo: `test/web/entradas-de-sale-en-la-carta.test.ts`.
 */

const FORMA_DEL_PEDIDO = z.strictObject({
  promocionId: identificador,
  sale: z.boolean(),
  seccionId: identificador,
});

export type PedidoDeSaleEnLaCarta = z.output<typeof FORMA_DEL_PEDIDO>;

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeSaleEnLaCarta(
  crudo: unknown,
): Resultado<PedidoDeSaleEnLaCarta, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
}
