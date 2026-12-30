import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../servidor/ofertas-de-venta_sin_emision";
import { sucursalDelPedido } from "../../../../../../servidor/sucursal-elegida";
import { cargarElDetalleDelComprobante } from "../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { CobrosDelDetalle } from "../../../../../../ui/plantillas/ventas-cargadas/CobrosDelDetalle.cliente";
import { textosDeCobros } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-cobros";
import { armarElDetalle } from "../../../../../../ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados";
import { PantallaDelComprobanteCargado } from "../../../../../../ui/plantillas/ventas-cargadas/PantallaDelComprobanteCargado";
import { sePuedeCorregir } from "../../../../../../ui/plantillas/ventas-cargadas/modelo-de-corregir-comprobante";
import {
  rutaDeAnularElComprobante,
  rutaDeCorregirElComprobante,
} from "../../../../../../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { textosDeAnularComprobante } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-anular-comprobante";
import { textosDeCorregirComprobante } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-corregir-comprobante";
import { textosDeComprobantesCargados } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados";
import {
  buscarCobrosAccion,
  desvincularCobroAccion,
  vincularCobrosAccion,
} from "../../../acciones-de-ventas-cargadas";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/ventas-cargadas/{id}`: el DETALLE de un comprobante cargado (CVC-3b-2), con «Cobros vinculados» (CVC-3). Se ve con `ventas_cargadas.ver`; un comprobante que no existe, de otra empresa o de una sucursal fuera del alcance de la
// persona sale como el genérico (no revela cuál). Las rutas fijas (`conceptos`, `puntos-de-venta`) ganan sobre esta. «Anular» solo con `ventas_cargadas.anular` y en un comprobante que no está anulado (3d-2a); «Corregir» (3d-2b) solo con `ventas_cargadas.corregir` y en una factura A, B o C que no está anulada. El título es el tipo y número (el único `h1`).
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
    const ofertas = await ofertasDeVentasCargadas(contexto);
    const sePuedeAnular = ofertas.anular && detalle.dato.estado !== "ANULADO";
    const d = detalle.dato;
    // A una nota de crédito no se le vinculan cobros (DEC-CVC-066); el resto lo vuelve a comprobar el servidor.
    const admiteCobros = d.clase !== "NOTA_DE_CREDITO" && d.estado === "REGISTRADO";
    const cobros = admiteCobros ? (
      <CobrosDelDetalle
        cobros={d.cobrosVinculados}
        total={d.importe}
        textos={textosDeCobros()}
        vinculo={
          ofertas.vincularCobros && !d.enCuentaCorriente
            ? {
                buscar: buscarCobrosAccion.bind(null, d.sucursalId),
                vincular: vincularCobrosAccion.bind(null, id),
              }
            : null
        }
        desvincular={ofertas.corregir ? desvincularCobroAccion.bind(null, id) : null}
        medioDerivado={d.medioDePago === null && !d.aCuenta}
        corregible={sePuedeCorregir(d)}
        marcarSinCobro={d.sinCobroVinculado}
      />
    ) : null;
    return conTitulo(
      armado.titulo,
      <PantallaDelComprobanteCargado
        detalle={armado}
        textos={textos}
        anular={sePuedeAnular ? rutaDeAnularElComprobante(id) : null}
        textoDeAnular={textosDeAnularComprobante().anular}
        corregir={
          ofertas.corregir && sePuedeCorregir(detalle.dato) ? rutaDeCorregirElComprobante(id) : null
        }
        textoDeCorregir={textosDeCorregirComprobante().corregir}
        cobros={cobros}
      />,
    );
  });
}
