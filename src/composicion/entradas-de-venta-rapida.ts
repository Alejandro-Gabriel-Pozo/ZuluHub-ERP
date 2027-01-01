import { z } from "zod";
import {
  decimal,
  identificador,
  leer,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";
import type { Resultado } from "../primitivas/resultado/resultado";

/**
 * La frontera de la venta rápida (mostrador): de lo que manda el navegador (el carrito) a lo que recibe `cotizarVentaRapida`. Solo se toma lo que el esquema declara: la empresa, la persona y
 * la SUCURSAL no se leen del pedido (las pone el servidor; el caso la vuelve a validar contra el alcance) y cualquier otra clave se descarta. Cantidades e importes llegan como TEXTO decimal (ADR-006),
 * nunca como número; esta capa solo dice si el dato tiene la FORMA pedida: si la cantidad es válida y múltiplo del paso, si el producto se vende o si una opción corresponde, lo decide el
 * servidor dentro de su transacción. Los topes son de forma (un pedido enorme no llega a la base): el de líneas es el de `venderYCobrar` (`vender-y-cobrar.ts`, `MAXIMO_DE_LINEAS`).
 */

export const MAXIMO_DE_LINEAS_DEL_CARRITO = 200;
export const MAXIMO_DE_OPCIONES_POR_LINEA = 50;

/** Topes de seguridad de la forma (el servidor valida todo contra el contenido de la versión vigente): 20 lugares, 99 unidades por lugar, 200 elecciones. */
export const MAXIMO_DE_LUGARES_DE_UNA_PROMOCION = 20;
export const MAXIMO_DE_UNIDADES_POR_LUGAR = 99;
export const MAXIMO_DE_ELECCIONES_DE_UNA_PROMOCION = 200;

/** Una elección de quien vende una promoción: por cada `(posición, unidad)`; en un lugar fijo no se manda plato; la medida solo si el plato ofrece varias. Sin precio ni cantidad. */
export const eleccionDeUnaPromocion = z.object({
  posicion: z.number().int().min(1).max(MAXIMO_DE_LUGARES_DE_UNA_PROMOCION),
  unidad: z.number().int().min(1).max(MAXIMO_DE_UNIDADES_POR_LUGAR),
  productoId: identificador.optional(),
  varianteOpcionId: identificador.optional(),
  opcionIds: z.array(identificador).max(MAXIMO_DE_OPCIONES_POR_LINEA),
});

/** Una promoción en el carrito o en la venta: el combo y sus elecciones. Se vende de a una (cantidad 1) y su precio es el del catálogo. */
export const promocionDeLaVenta = z.object({
  productoId: identificador,
  elecciones: z.array(eleccionDeUnaPromocion).min(1).max(MAXIMO_DE_ELECCIONES_DE_UNA_PROMOCION),
});

const lineaDeProducto = z.object({
  productoId: identificador,
  varianteId: identificador.optional(),
  opcionIds: z.array(identificador).max(MAXIMO_DE_OPCIONES_POR_LINEA),
  cantidad: decimal,
  /** Solo para un producto en precio abierto (decisión 179): el servidor rechaza uno si el catálogo trae precio. */
  precioAbierto: decimal.optional(),
  /** Para ver el total con otro importe antes de cargar a la habitación (DEC-VEN-196): es una lectura; quién puede cargarlo lo decide la escritura. */
  importeCambiado: decimal.optional(),
});

/** Una línea del carrito: un producto suelto o una promoción (E8-T10, PR-E2a). */
const linea = z.union([lineaDeProducto, z.object({ promocion: promocionDeLaVenta })]);

const formaDelCarrito = z.object({ lineas: z.array(linea).max(MAXIMO_DE_LINEAS_DEL_CARRITO) });

export type EntradaWebDeCotizarElCarrito = z.infer<typeof formaDelCarrito>;

export function entradaDeCotizarElCarrito(
  crudo: unknown,
): Resultado<EntradaWebDeCotizarElCarrito, ErrorDeEntrada> {
  return leer(formaDelCarrito, crudo);
}
