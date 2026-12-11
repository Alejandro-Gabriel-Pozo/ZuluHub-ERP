import { errorDeCodigo } from "../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../servidor/ofertas-de-venta_sin_emision";
import { sucursalDelPedido } from "../../../../../../servidor/sucursal-elegida";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDelImportador } from "../../../../../../ui/plantillas/ventas-cargadas/FormularioDelImportador.cliente";
import { RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS } from "../../../../../../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { textosDeImportarComprobantes } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-importar-comprobantes";
import {
  confirmarImportacionAccion,
  subirReporteAccion,
} from "../../../acciones-de-ventas-cargadas";

// `/ventas-cargadas/importar`: el importador de ARCA (CVC-7c). Se ve con `ventas_cargadas.importar` (gerente y administrador); sin ella, o con el módulo apagado, sale «sin permiso». La sucursal de trabajo es la elegida en
// el dispositivo (la verifica el servidor en cada pedido: nunca «todas»); se liga a las acciones con `bind` y no viaja en el formulario. El archivo es lo único que sube la persona y no se guarda en el servidor.
export default async function PaginaDelImportador() {
  return pantallaDeOperacion(
    { titulo: "ventas_cargadas.importar.titulo" },
    async ({ contexto }) => {
      const ofertas = await ofertasDeVentasCargadas(contexto);
      if (!ofertas.importar) return <ErrorDelDetalle error={errorDeCodigo("SIN_PERMISO")} />;
      const sucursales = await sucursalDelPedido(contexto);
      const elegida = sucursales.ok ? sucursales.dato.elegida : null;
      return (
        <FormularioDelImportador
          subir={subirReporteAccion.bind(null, elegida)}
          confirmar={confirmarImportacionAccion.bind(null, elegida)}
          textos={textosDeImportarComprobantes()}
          rutaDePuntos={ofertas.ver ? RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS : null}
        />
      );
    },
  );
}
