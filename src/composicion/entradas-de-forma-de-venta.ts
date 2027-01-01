import { z } from "zod";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de «Cómo se vende» de un producto, SOLO fracciones: de lo que arma la página a lo que acepta `cambiarFormaDeVenta`. Pura: sin base ni servidor.
 *
 * Lista de permitidos (`z.strictObject`: una clave de más lo rechaza entero; la empresa y la persona las pone el servidor): `productoId`, `versionEsperada` (la que vio quien pidió el cambio) y
 * `porciones`, el ESTADO que se quiere (no alterna): una o varias de 2, 4 y 8 (½, ¼, ⅛; dueño, 12/11/2026) o una lista vacía para volver a «por unidad». Acá NO viajan la unidad de venta ni el paso:
 * esta puerta solo sabe de fracciones (el peso y cualquier otra unidad quedan fuera de alcance y no se pueden pedir por acá), y el paso lo DERIVA el caso de uso de la porción más fina. Como fija un
 * estado y no lo alterna, repetir el pedido es seguro (`yaEstaba` del caso de uso). Previene: un pedido que alterna (el doble toque deshace lo hecho), uno que cuela peso o un paso a mano, o uno que trae la
 * empresa o la persona del navegador. Chequeo: `entradas-de-forma-de-venta.test.ts`.
 */

const FORMA_DEL_PEDIDO = z.strictObject({
  productoId: identificador,
  versionEsperada: z.number().int().min(1).max(2_000_000_000),
  porciones: z.array(z.union([z.literal(2), z.literal(4), z.literal(8)])).max(3),
});

export type PedidoDeFormaDeVenta = z.output<typeof FORMA_DEL_PEDIDO>;

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). Repetidas o desordenadas las valida después el dominio. */
export function leerElPedidoDeFormaDeVenta(
  crudo: unknown,
): Resultado<PedidoDeFormaDeVenta, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
}
