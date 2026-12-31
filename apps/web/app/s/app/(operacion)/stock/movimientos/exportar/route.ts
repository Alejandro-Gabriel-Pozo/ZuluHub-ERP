import { descargarElArchivoDeMovimientos } from "../../../../../../../pantallas/descarga-de-stock";

// `/stock/movimientos/exportar?desde=AAAA-MM-DD&hasta=AAAA-MM-DD`: los movimientos de la sucursal elegida en el período, como archivo de Excel. Solo GET (HEAD responde 405). El servidor decide sesión, empresa,
// sucursal y permisos; del pedido solo se leen las dos fechas. Nunca se cachea ni se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Tope de la función: 30 s. Lee hasta 20.000 filas en una transacción y escribe el archivo en memoria; no llama a nadie de afuera. Chequeo: `test/web/max-duration.test.ts`.
export const maxDuration = 30;

export async function GET(pedido: Request): Promise<Response> {
  return descargarElArchivoDeMovimientos(new URL(pedido.url).searchParams);
}

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
