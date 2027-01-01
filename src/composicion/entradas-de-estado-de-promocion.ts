import { z } from "zod";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de «Desactivar» / «Reactivar» una promoción: de lo que arma la página a lo que aceptan `pausarConjunto` y `reactivarConjunto`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: del pedido solo se leen estas claves (`z.strictObject`: una de más lo rechaza entero; la empresa y la persona las pone el servidor). `activa` es el ESTADO que se
 * quiere (no alterna): por eso repetir el pedido es seguro (`yaEstaba` del caso de uso). Previene: un pedido que alterna y el doble toque deshace lo hecho, o uno que trae la empresa del
 * navegador. Chequeo: `test/web/entradas-de-estado-de-promocion.test.ts`.
 */

const FORMA_DEL_PEDIDO = z.strictObject({
  promocionId: identificador,
  activa: z.boolean(),
});

export type PedidoDeEstadoDePromocion = z.output<typeof FORMA_DEL_PEDIDO>;

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeEstadoDePromocion(
  crudo: unknown,
): Resultado<PedidoDeEstadoDePromocion, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
}
