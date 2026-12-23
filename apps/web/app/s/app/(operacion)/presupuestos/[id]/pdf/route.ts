import { descargarElPdfDePresupuesto } from "../../../../../../../pantallas/descarga-del-pdf-de-presupuesto";

// `/presupuestos/[id]/pdf` (P4b): el PDF firmado (redirige al enlace de 60 s del almacén) o el borrador sin firma (descarga). Solo GET; el servidor decide sesión, empresa, permiso y sucursal; el
// id es lo único que viene de la URL. Nunca se cachea ni se genera al compilar.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Tope de la función: 10 s (dibujar un borrador es del orden del PDF de un comprobante; el firmado solo redirige).
export const maxDuration = 10;

export async function GET(
  _pedido: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return descargarElPdfDePresupuesto(id);
}
