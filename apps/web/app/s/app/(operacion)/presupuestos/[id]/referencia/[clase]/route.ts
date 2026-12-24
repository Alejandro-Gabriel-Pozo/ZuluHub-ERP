import { descargarElArchivoDeReferencia } from "../../../../../../../../pantallas/descarga-de-referencia-de-presupuesto";

// `/presupuestos/[id]/referencia/[clase]` (P6): el archivo de la orden de compra o del expediente. Solo GET; el servidor decide sesión, empresa, permiso y sucursal. Nunca se cachea.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ id: string; clase: string }> },
): Promise<Response> {
  const { id, clase } = await params;
  return descargarElArchivoDeReferencia(id, clase);
}
