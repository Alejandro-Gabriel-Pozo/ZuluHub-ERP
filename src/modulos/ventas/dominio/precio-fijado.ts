import type { PrecioUnitario } from "../../../primitivas/dinero/precio-unitario";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import type { PrecioDeLaLinea } from "./precio-abierto";

/**
 * El precio de una línea que el SERVIDOR fija (el cobro de una cuota de abono: el importe quedó congelado al generarla, DEC-RES-195). Nunca sale del pedido. Si coincide con el del catálogo la línea
 * queda como de catálogo; si no, como precio abierto (la base ya admite ese origen), para que la línea no diga que su precio salió de una lista que decía otra cosa.
 * Chequeo: `precio-fijado.test.ts`.
 */
export function precioDeLaLineaFijado(
  precioCotizado: PrecioUnitario | null,
  fijado: PrecioUnitario,
): PrecioDeLaLinea {
  const igualAlCatalogo =
    precioCotizado !== null &&
    precioUnitarioATexto(precioCotizado) === precioUnitarioATexto(fijado);
  return { origen: igualAlCatalogo ? "CATALOGO" : "ABIERTO", precioUnitario: fijado };
}
