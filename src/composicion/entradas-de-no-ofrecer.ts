import { z } from "zod";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de «No ofrecer hoy» / «Volver a ofrecer» (0174): de lo que arma la página a lo que acepta `noOfrecerHoy`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: del pedido solo se leen estas claves (`z.strictObject`: una de más lo rechaza entero). La empresa y la persona las pone el servidor y el LOCAL NO viaja en el pedido: lo resuelve el
 * servidor desde la sucursal elegida (nunca el navegador). `renglon.tipo` es un conjunto cerrado (`PRODUCTO` o `FAMILIA`); `fuera` es el ESTADO que se quiere (no alterna): por eso repetir el pedido es
 * seguro (regla `YA_ESTABA` del caso de uso). Previene: sacar de la carta en un local que eligió el navegador, y un pedido que alterna y el doble toque deshace lo hecho. Chequeo: `entradas-de-no-ofrecer.test.ts`.
 */
const FORMA_DEL_PEDIDO = z.strictObject({
  renglon: z.strictObject({ tipo: z.enum(["PRODUCTO", "FAMILIA"]), id: identificador }),
  fuera: z.boolean(),
});

export type PedidoDeNoOfrecer = z.output<typeof FORMA_DEL_PEDIDO>;

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeNoOfrecer(
  crudo: unknown,
): Resultado<PedidoDeNoOfrecer, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
}
