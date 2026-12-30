import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../../servidor/ofertas-de-venta_sin_emision";
import { sucursalDelPedido } from "../../../../../../../servidor/sucursal-elegida";
import {
  cargarElDetalleDelComprobante,
  cargarLosDatosParaCorregir,
  nuevoIdDeAltaDeVentaCargada,
} from "../../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarElDetalle } from "../../../../../../../ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados";
import { valoresParaCorregir } from "../../../../../../../ui/plantillas/ventas-cargadas/modelo-de-corregir-comprobante";
import { PantallaDeCorregirComprobante } from "../../../../../../../ui/plantillas/ventas-cargadas/PantallaDeCorregirComprobante";
import { PantallaDelComprobanteCargado } from "../../../../../../../ui/plantillas/ventas-cargadas/PantallaDelComprobanteCargado";
import { RUTA_DE_VENTAS_CARGADAS } from "../../../../../../../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import {
  textosDeCorregirComprobante,
  tituloDeCorregir,
} from "../../../../../../../ui/plantillas/ventas-cargadas/textos-de-corregir-comprobante";
import { textosDeCobros } from "../../../../../../../ui/plantillas/ventas-cargadas/textos-de-cobros";
import { textosDeComprobantesCargados } from "../../../../../../../ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados";
import { textosDeLaCargaDeComprobante } from "../../../../../../../ui/plantillas/ventas-cargadas/textos-de-la-carga-de-comprobante";
import {
  buscarClientesAccion,
  buscarCobrosAccion,
  buscarTicketsAccion,
  corregirComprobanteAccion,
} from "../../../../acciones-de-ventas-cargadas";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/ventas-cargadas/{id}/corregir`: «Corregir» una factura cargada (CVC-3d-2b). Se ve con `ventas_cargadas.corregir` (gerente y administrador; el operador no); un comprobante que no existe, de otra empresa o de una sucursal
// fuera del alcance sale como el genérico. Uno ya anulado, o que no es una factura A, B o C, no tiene qué corregir desde acá: sale el detalle de siempre. La página fija UN id de intento al abrirse (la clave del comprobante nuevo:
// el doble clic y el reintento son UNA corrección) y liga a la acción el comprobante y la `version` que vio (`.bind`: no viajan en un campo); si otra persona lo tocó, el servidor avisa. El cobro lo conserva el servidor si no se toca; los cobros vinculados se pueden cambiar (CVC-3).
export default async function PaginaDeCorregirElComprobante({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "roles.modulo.venta_sin_emision" }, async ({ contexto }) => {
    const ofertas = await ofertasDeVentasCargadas(contexto);
    if (!ofertas.corregir) return <ErrorDelDetalle error={errorDeCodigo("SIN_PERMISO")} />;
    const detalle = await cargarElDetalleDelComprobante(contexto, id);
    if (!detalle.ok) return <ErrorDelDetalle error={detalle.error} />;
    const sucursales = await sucursalDelPedido(contexto);
    const sucursal = sucursales.ok
      ? (sucursales.dato.elegibles.find((s) => s.id === detalle.dato.sucursalId)?.nombre ?? null)
      : null;
    const textosDelDetalle = textosDeComprobantesCargados();
    const armado = armarElDetalle(detalle.dato, sucursal, textosDelDetalle.alicuotas);
    const inicial = valoresParaCorregir(detalle.dato);
    if (inicial === null) {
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
    const datos = await cargarLosDatosParaCorregir(contexto, detalle.dato.sucursalId);
    if (!datos.ok) return <ErrorDelDetalle error={datos.error} />;
    const { referencia, caeVencimiento, fechaDeServicioDesde, fechaDeServicioHasta } = detalle.dato;
    const textos = textosDeCorregirComprobante();
    return conTitulo(
      tituloDeCorregir(armado.titulo),
      <PantallaDeCorregirComprobante
        datos={datos.dato}
        textos={textosDeLaCargaDeComprobante()}
        textosDeLaCorreccion={textos.correccion}
        inicial={inicial}
        accion={corregirComprobanteAccion.bind(
          null,
          id,
          detalle.dato.version,
          nuevoIdDeAltaDeVentaCargada(),
          {
            clienteId: detalle.dato.clienteId,
            referencia,
            caeVencimiento,
            fechaDeServicioDesde,
            fechaDeServicioHasta,
            fechaDeVencimientoDePago: detalle.dato.fechaDeVencimientoDePago,
          },
        )}
        buscarClientes={buscarClientesAccion}
        buscarTickets={buscarTicketsAccion.bind(null, detalle.dato.sucursalId, id)}
        rutaDeCargar={RUTA_DE_VENTAS_CARGADAS}
        buscarCobros={buscarCobrosAccion.bind(null, detalle.dato.sucursalId)}
        textosDeCobros={textosDeCobros()}
        cobros={{
          comprobanteId: id,
          total: detalle.dato.importe,
          cobros: detalle.dato.cobrosVinculados.map((c) => ({
            ...c,
            tope: c.disponible ?? c.importeCubierto,
          })),
        }}
      />,
    );
  });
}
