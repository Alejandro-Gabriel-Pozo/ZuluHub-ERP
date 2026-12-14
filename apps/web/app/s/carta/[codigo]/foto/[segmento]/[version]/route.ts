import { puertaOpcional } from "../../../../../../../servidor/pedido";
import { atenderLaFotoDeProducto } from "../../../../../../../servidor/respuesta-de-logo";

// `/<código>/foto/<segmento>/<versión>.webp` (DEC-CAT-044): la foto de un producto, traída del proveedor por el servidor y entregada desde la dirección de la propia carta (la CSP solo
// deja imágenes propias). El segmento identifica al producto por su SUFIJO (nunca el id interno, C-12). Solo GET (y HEAD, que Next deriva de él); cualquier otro método responde 405. Todo
// lo que no se sirve es un 404 neutro.
// `node:https` y `node:dns` necesitan Node: nunca en el borde. Y no se genera al compilar: depende de la base y del host.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// El traedor corta a los 4 s y la lectura de la carta es la de la página: 10 s alcanzan con margen, y una función colgada no queda abierta de más.
export const maxDuration = 10;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ codigo: string; segmento: string; version: string }> },
): Promise<Response> {
  const { codigo, segmento, version } = await params;
  // S2 y H-DOM-1: el host se resuelve OTRA VEZ acá y la carta se busca en la marca y en el dueño de ESTE host (la puerta entera).
  const puerta = await puertaOpcional("CARTA");
  return atenderLaFotoDeProducto(puerta, codigo, segmento, version);
}
