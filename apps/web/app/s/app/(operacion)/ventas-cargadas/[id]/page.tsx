import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { sucursalDelPedido } from "../../../../../../servidor/sucursal-elegida";
import { cargarElDetalleDelComprobante } from "../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarElDetalle } from "../../../../../../ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados";
import { PantallaDelComprobanteCargado } from "../../../../../../ui/plantillas/ventas-cargadas/PantallaDelComprobanteCargado";
import { textosDeComprobantesCargados } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/ventas-cargadas/{id}`: el DETALLE de un comprobante cargado, de solo lectura (CVC-3b-2). Se ve con `ventas_cargadas.ver`; un comprobante que no existe, de otra empresa o de una sucursal fuera del alcance de la
// persona sale como el genérico (no revela cuál). Las rutas fijas (`conceptos`, `puntos-de-venta`) ganan sobre esta. Sin botones: corregir y anular son de 3d. El título es el tipo y número (el único `h1`).
export default async function PaginaDelComprobanteCargado({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "roles.modulo.venta_sin_emision" }, async ({ contexto }) => {
    const detalle = await cargarElDetalleDelComprobante(contexto, id);
    if (!detalle.ok) return <ErrorDelDetalle error={detalle.error} />;
    const sucursales = await sucursalDelPedido(contexto);
    const sucursal = sucursales.ok
      ? (sucursales.dato.elegibles.find((s) => s.id === detalle.dato.sucursalId)?.nombre ?? null)
      : null;
    const textos = textosDeComprobantesCargados();
    const armado = armarElDetalle(detalle.dato, sucursal, textos.alicuotas);
    return conTitulo(
      armado.titulo,
      <PantallaDelComprobanteCargado detalle={armado} textos={textos} />,
    );
  });
}
