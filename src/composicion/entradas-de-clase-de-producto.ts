import { z } from "zod";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de «Cambiar clase» de un producto: de lo que arma la página a lo que acepta `cambiarClaseDeProducto`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: del pedido solo se leen estas claves (`z.strictObject`: una de más lo rechaza entero; la empresa y la persona las pone el servidor). `claseNueva` es el ESTADO que se quiere
 * (no alterna) y solo admite las dos clases que se cambian entre sí (VENDIBLE y REVENTA): por eso repetir el pedido es seguro (`yaEstaba` del caso de uso). `versionEsperada` es la que vio quien
 * pidió el cambio. Previene: un pedido que alterna y el doble toque deshace lo hecho, o uno que trae la empresa o la persona del navegador. Chequeo: `entradas-de-clase-de-producto.test.ts`.
 */

const FORMA_DEL_PEDIDO = z.strictObject({
  productoId: identificador,
  claseNueva: z.enum(["VENDIBLE", "REVENTA"]),
  versionEsperada: z.number().int().min(1).max(2_000_000_000),
});

export type PedidoDeClaseDeProducto = z.output<typeof FORMA_DEL_PEDIDO>;

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeClaseDeProducto(
  crudo: unknown,
): Resultado<PedidoDeClaseDeProducto, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
}
