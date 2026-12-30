import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../../servidor/ofertas-de-venta_sin_emision";
import { errorConElPermisoQueFalta } from "../../../../../../../servidor/permisos-de-la-persona";
import { sucursalDelPedido } from "../../../../../../../servidor/sucursal-elegida";
import { cargarElDetalleDelComprobante } from "../../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarElDetalle } from "../../../../../../../ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados";
import { PantallaDelComprobanteCargado } from "../../../../../../../ui/plantillas/ventas-cargadas/PantallaDelComprobanteCargado";
import { PantallaDeAnularComprobante } from "../../../../../../../ui/plantillas/ventas-cargadas/PantallaDeAnularComprobante";
import { textosDeComprobantesCargados } from "../../../../../../../ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados";
import {
  textosDeAnularComprobante,
  tituloDeAnular,
} from "../../../../../../../ui/plantillas/ventas-cargadas/textos-de-anular-comprobante";
import { anularComprobanteAccion } from "../../../../acciones-de-ventas-cargadas";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/ventas-cargadas/{id}/anular`: «Anular» un comprobante cargado (CVC-3d-2a). Se ve con `ventas_cargadas.anular` (gerente y administrador; el operador no); un comprobante que no existe, de otra empresa o de una sucursal
// fuera del alcance sale como el genérico. Uno ya anulado no tiene qué anular: sale el detalle de siempre sin formulario. La página liga a la acción el comprobante y la `version` que vio (`.bind`: no viajan en un campo);
// el servidor la compara y, si otra persona lo tocó, avisa. Sin «Volver»: alcanza el navegador (S-2 de la ficha 3d).
export default async function PaginaDeAnularElComprobante({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "roles.modulo.venta_sin_emision" }, async ({ contexto }) => {
    const ofertas = await ofertasDeVentasCargadas(contexto);
    if (!ofertas.anular) {
      const sinPermiso = errorDeCodigo("SIN_PERMISO");
      return (
        <ErrorDelDetalle
          error={await errorConElPermisoQueFalta(contexto, sinPermiso, ["ventas_cargadas.anular"])}
        />
      );
    }
    const detalle = await cargarElDetalleDelComprobante(contexto, id);
    if (!detalle.ok) return <ErrorDelDetalle error={detalle.error} />;
    const sucursales = await sucursalDelPedido(contexto);
    const sucursal = sucursales.ok
      ? (sucursales.dato.elegibles.find((s) => s.id === detalle.dato.sucursalId)?.nombre ?? null)
      : null;
    const textosDelDetalle = textosDeComprobantesCargados();
    const armado = armarElDetalle(detalle.dato, sucursal, textosDelDetalle.alicuotas);
    // Uno ya anulado no tiene qué anular: se ve como siempre, sin formulario.
    if (detalle.dato.estado === "ANULADO") {
      return conTitulo(
        armado.titulo,
        <PantallaDelComprobanteCargado
          detalle={armado}
          textos={textosDelDetalle}
          anular={null}
          textoDeAnular=""
        />,
      );
    }
    return conTitulo(
      tituloDeAnular(armado.titulo),
      <PantallaDeAnularComprobante
        detalle={armado}
        accion={anularComprobanteAccion.bind(null, id, detalle.dato.version)}
        textos={textosDeAnularComprobante()}
      />,
    );
  });
}
