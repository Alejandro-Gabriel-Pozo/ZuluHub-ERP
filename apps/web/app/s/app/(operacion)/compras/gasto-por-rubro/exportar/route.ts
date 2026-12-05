import { descargarElArchivoDelGastoPorRubro } from "../../../../../../../pantallas/descarga-del-gasto-por-rubro";

// `/compras/gasto-por-rubro/exportar?desde=AAAA-MM-DD&hasta=AAAA-MM-DD`: el gasto por rubro y sucursal de los meses del período, como archivo de Excel. Solo GET (y HEAD, que Next deriva de él: se rechaza con 405); cualquier otro método responde 405.
// El servidor decide sesión, empresa, permisos y alcance; del pedido solo se leen las dos fechas. Nunca se cachea ni se genera al compilar. Es una lectura: no deja nada escrito.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Tope de la función: 30 s. Lee hasta 20.000 filas en una transacción de solo lectura y escribe el archivo en memoria; no llama a nadie de afuera. Chequeo: `test/web/max-duration.test.ts`.
export const maxDuration = 30;

export async function GET(pedido: Request): Promise<Response> {
  return descargarElArchivoDelGastoPorRubro(new URL(pedido.url).searchParams);
}

export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
