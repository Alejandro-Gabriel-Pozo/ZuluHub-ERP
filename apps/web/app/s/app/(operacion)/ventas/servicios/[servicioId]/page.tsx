import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { detalleDelServicioDeLaPagina } from "../../../../../../../servidor/servicios";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { DetalleDelServicio } from "../../../../../../../ui/plantillas/servicio/DetalleDelServicio";
import { cursorDeLaDireccion } from "../../../../../../../ui/plantillas/servicio/modelo-del-servicio";
import { textosDelServicio } from "../../../../../../../ui/plantillas/servicio/textos-del-servicio";

type PropsDePagina = Readonly<{
  params: Promise<{ servicioId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/ventas/servicios/[servicioId]` (SAL-SRV, D9): un servicio con su total cobrado y SOLO sus tickets, por cursor. El id es lo único que viene de la URL (más `despues`, el último ticket que se vio): la empresa, la persona y el
// alcance de sucursal los decide el servidor. Un id mal escrito, de otra empresa o de otra sucursal sale igual que uno que no existe (el genérico): no se distingue.
export default async function PaginaDelDetalleDelServicio({ params, searchParams }: PropsDePagina) {
  const { servicioId } = await params;
  const cursor = cursorDeLaDireccion((await searchParams)["despues"]);
  return pantallaDeOperacion({ titulo: "ventas.servicio.titulo" }, async ({ contexto }) => {
    const detalle = await detalleDelServicioDeLaPagina(
      contexto,
      servicioId,
      cursor === undefined ? undefined : { emitidoEn: cursor.instante, id: cursor.id },
    );
    if (!detalle.ok) return <ErrorDelDetalle error={detalle.error} />;
    return <DetalleDelServicio detalle={detalle.dato} textos={textosDelServicio()} />;
  });
}
