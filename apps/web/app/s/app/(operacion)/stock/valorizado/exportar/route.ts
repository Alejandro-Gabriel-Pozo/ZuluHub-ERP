import { descargarElArchivoDeExistencias } from "../../../../../../../pantallas/descarga-de-stock";

// `/stock/valorizado/exportar`: las existencias valorizadas de la sucursal elegida, como archivo de Excel. Solo GET (HEAD responde 405). El servidor decide sesión, empresa, sucursal y permisos; del pedido no se
// lee nada. Nunca se cachea ni se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Tope de la función: 30 s. Lee hasta 20.000 filas en una transacción y escribe el archivo en memoria; no llama a nadie de afuera. Chequeo: `test/web/max-duration.test.ts`.
export const maxDuration = 30;

export async function GET(): Promise<Response> {
  return descargarElArchivoDeExistencias();
}

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
