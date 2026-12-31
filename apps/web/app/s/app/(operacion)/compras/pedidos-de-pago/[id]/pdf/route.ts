import { descargarElPdfDelPedido } from "../../../../../../../../pantallas/descarga-del-pedido-de-pago";

// `/compras/pedidos-de-pago/[id]/pdf`: el pedido para mandarlo por otro medio (DEC-COM-276). Solo GET; el servidor decide sesión, empresa, permiso y alcance; el id es lo único que viene de la URL. Nunca se cachea.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return descargarElPdfDelPedido(id);
}
