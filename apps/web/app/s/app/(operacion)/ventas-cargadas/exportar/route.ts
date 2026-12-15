import { descargarElArchivoDeComprobantes } from "../../../../../../pantallas/descarga-de-comprobantes-cargados";

// `/ventas-cargadas/exportar?desde=AAAA-MM-DD&hasta=AAAA-MM-DD[&sucursal=<id>][&formato=xlsx|csv]`: el archivo de los comprobantes de venta cargados del período, como descarga (Excel por omisión). Solo GET; cualquier otro método
// responde 405 (HEAD incluido, ver abajo). El servidor decide sesión, empresa, permisos (`ventas_cargadas.exportar`) y alcance de sucursales; la sucursal que llega se valida contra el alcance, nunca se asume «todas». Nunca
// se cachea ni se genera al compilar. Cada descarga deja su registro de auditoría (quién, cuándo, sucursal, período y cantidad de filas, sin los datos).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Tope de la función: 30 s. Lee hasta 20.000 filas en una transacción y escribe el archivo en memoria; no llama a nadie de afuera. Supuesto con margen hasta medirlo en la base real de preview.
// Next: `maxDuration` en un route.ts. Chequeo: `test/web/max-duration.test.ts`.
export const maxDuration = 30;

export async function GET(pedido: Request): Promise<Response> {
  return descargarElArchivoDeComprobantes(new URL(pedido.url).searchParams);
}

// HEAD no exporta ni deja registro de auditoría: Next lo derivaría de GET y correría toda la exportación sin mandar el cuerpo. Se rechaza con 405.
export function HEAD(): Response {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
