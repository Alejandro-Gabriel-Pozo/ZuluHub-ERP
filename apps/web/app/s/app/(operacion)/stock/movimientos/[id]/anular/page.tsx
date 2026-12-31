import { pantallaDeMovimiento } from "../../../../../../../../pantallas/pantalla-de-movimiento";

type PropsDePagina = Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/stock/movimientos/[id]/anular`: el detalle de la anulación (maqueta `stock.html`, 09/11/2026). El identificador de la dirección es lo único que viene del navegador: el servidor valida que el movimiento sea
// de la empresa, esté en el alcance y sea anulable al enviar.
export default async function PaginaDeAnular({ params, searchParams }: PropsDePagina) {
  const { id } = await params;
  const { deposito } = await searchParams;
  return pantallaDeMovimiento("ANULAR", id, typeof deposito === "string" ? deposito : "");
}
