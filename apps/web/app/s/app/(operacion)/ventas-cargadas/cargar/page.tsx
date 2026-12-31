import { errorDeCodigo } from "../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../servidor/ofertas-de-venta_sin_emision";
import {
  cargarLosDatosParaCargar,
  nuevoIdDeAltaDeVentaCargada,
} from "../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeCargaDeComprobante } from "../../../../../../ui/plantillas/ventas-cargadas/PantallaDeCargaDeComprobante";
import { RUTA_DE_CARGAR_COMPROBANTE } from "../../../../../../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { textosDeCobros } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-cobros";
import { textosDeLaCargaDeComprobante } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-la-carga-de-comprobante";
import {
  buscarClientesAccion,
  buscarCobrosAccion,
  buscarFacturasAccion,
  buscarTicketsAccion,
  cargarComprobanteAccion,
} from "../../../acciones-de-ventas-cargadas";

// `/ventas-cargadas/cargar`: «Cargar comprobante» (CVC-3c-2): el formulario para cargar a mano una factura que ya existe afuera. Se ve con `ventas_cargadas.cargar` (gerente, administrador y operador, este
// último solo en su sucursal); sin ella, o con el módulo apagado, sale «sin permiso». La sucursal es la elegida en el dispositivo (la verifica el servidor). La página fija UN id de intento al abrirse y lo
// liga a la acción junto con la sucursal: el doble clic y el reintento son una sola carga; abrir de nuevo (o «Cargar otro») es otro intento. No lleva nada de la dirección.
export default async function PaginaDeCargarComprobante() {
  return pantallaDeOperacion({ titulo: "ventas_cargadas.accion.cargar" }, async ({ contexto }) => {
    const ofertas = await ofertasDeVentasCargadas(contexto);
    if (!ofertas.cargar) return <ErrorDelDetalle error={errorDeCodigo("SIN_PERMISO")} />;
    const datos = await cargarLosDatosParaCargar(contexto);
    if (!datos.ok) return <ErrorDelDetalle error={datos.error} />;
    return (
      <PantallaDeCargaDeComprobante
        datos={datos.dato}
        textos={textosDeLaCargaDeComprobante()}
        accion={cargarComprobanteAccion.bind(
          null,
          nuevoIdDeAltaDeVentaCargada(),
          datos.dato.sucursal.id,
        )}
        buscar={buscarFacturasAccion.bind(null, datos.dato.sucursal.id)}
        buscarClientes={buscarClientesAccion}
        buscarTickets={buscarTicketsAccion.bind(null, datos.dato.sucursal.id, null)}
        rutaDeCargar={RUTA_DE_CARGAR_COMPROBANTE}
        buscarCobros={buscarCobrosAccion.bind(null, datos.dato.sucursal.id)}
        textosDeCobros={textosDeCobros()}
      />
    );
  });
}
