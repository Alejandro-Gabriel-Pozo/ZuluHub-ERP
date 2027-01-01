import { z } from "zod";
import { MAXIMO_DE_CODIGOS_POR_LOTE, type FilaDeCodigo } from "../modulos/catalogo/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { leer, texto } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de la asignación masiva de códigos de producto (17/12/2026): de lo que manda la pantalla (una lista de pares producto y código) a lo que acepta `asignarCodigosDeProducto`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: cada fila solo puede traer `productoId` y `codigo`, ambos texto (`.strict()`: cualquier otra clave, como una empresa o una persona, hace inválido el pedido; las pone el servidor).
 * Qué es un id o un código válido lo decide el dominio dentro de la transacción, fila por fila. El tope de filas es el del dominio (`MAXIMO_DE_CODIGOS_POR_LOTE`, una sola constante) y se repite acá solo
 * para no leer una lista enorme antes de rechazarla; vacío o sobre el tope sale `PEDIDO_INVALIDO` sin escribir nada.
 * Chequeo: `test/web/entradas-de-codigos-de-producto.test.ts`.
 */

const FORMA_DE_LA_FILA = z.object({ productoId: texto, codigo: texto }).strict();

export function leerLasFilasDeCodigos(
  crudo: unknown,
): Resultado<readonly FilaDeCodigo[], "PEDIDO_INVALIDO"> {
  if (!Array.isArray(crudo)) return err("PEDIDO_INVALIDO");
  const filas: readonly unknown[] = crudo;
  if (filas.length === 0 || filas.length > MAXIMO_DE_CODIGOS_POR_LOTE)
    return err("PEDIDO_INVALIDO");
  const leidas: FilaDeCodigo[] = [];
  for (const fila of filas) {
    const forma = leer(FORMA_DE_LA_FILA, fila);
    if (!forma.ok) return err("PEDIDO_INVALIDO");
    leidas.push({ productoId: forma.valor.productoId, codigo: forma.valor.codigo });
  }
  return ok(leidas);
}
