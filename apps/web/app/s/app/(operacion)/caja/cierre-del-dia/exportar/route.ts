import { descargarElArchivoDeLaCaja } from "../../../../../../../pantallas/descarga-de-la-caja-del-dia";

// `/caja/cierre-del-dia/exportar?fecha=AAAA-MM-DD`: la caja de ese día en la sucursal elegida, como archivo de Excel. Solo GET (HEAD responde 405). El servidor decide sesión, empresa, sucursal y permisos;
// del pedido solo se lee la fecha. Nunca se cachea ni se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Tope de la función: 30 s. Lee la conciliación y los movimientos de un día en una transacción y escribe el archivo en memoria. Chequeo: `test/web/max-duration.test.ts`.
export const maxDuration = 30;

export async function GET(pedido: Request): Promise<Response> {
  return descargarElArchivoDeLaCaja(new URL(pedido.url).searchParams);
}

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
