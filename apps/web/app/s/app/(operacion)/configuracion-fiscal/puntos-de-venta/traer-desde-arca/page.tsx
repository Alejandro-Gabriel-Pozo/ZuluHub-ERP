import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLosPuntosDeVenta } from "../../../../../../../servidor/configuracion-fiscal";
import { traerLosPuntosDeVentaDeArca } from "../../../../../../../servidor/facturacion";
import { accionesDePuntosDeVenta } from "../../../../../../../servidor/modulos";
import { sucursalesAbiertasParaElegir } from "../../../../../../../servidor/sucursal-elegida";
import { RUTAS_DE_CONFIGURACION } from "../../../../../../../ui/plantillas/configuracion-fiscal/lista-de-lo-que-falta";
import { ConMigas } from "../../../../../../../ui/plantillas/configuracion-fiscal/MigasDeConfiguracion";
import { armarTraerDesdeArca } from "../../../../../../../ui/plantillas/configuracion-fiscal/modelo-de-traer-desde-arca";
import { TraerDesdeArca } from "../../../../../../../ui/plantillas/configuracion-fiscal/TraerDesdeArca.cliente";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { crearPuntoDeVentaAccion } from "../../../../acciones-de-config-fiscal";

// `/configuracion-fiscal/puntos-de-venta/traer-desde-arca`: los puntos de venta que ARCA tiene para facturar por web services y Pedernal todavía no
// (DEC-FIS-050). El emisor sale del estado de la configuración del servidor, no del navegador; las sucursales, de las ABIERTAS. La lista la arma el servidor
// al abrirse (una sola pregunta a ARCA, con tope de frecuencia); «Agregar» es el alta de siempre y la valida el servidor.
export default async function PaginaDeTraerDesdeArca() {
  return pantallaDeOperacion(
    { titulo: "fiscal.pantalla.config_pv_traer" },
    async ({ contexto }) => {
      const puntos = await cargarLosPuntosDeVenta(contexto);
      if (!puntos.ok) return <ErrorDelDetalle error={puntos.error} />;
      const sucursales = await sucursalesAbiertasParaElegir(contexto);
      if (!sucursales.ok) return <ErrorDelDetalle error={sucursales.error} />;
      const deArca = await traerLosPuntosDeVentaDeArca(contexto, {
        emisorId: puntos.dato.emisorId,
      });
      if (!deArca.ok) return <ErrorDelDetalle error={deArca.error} />;
      const acciones = await accionesDePuntosDeVenta(contexto);
      return (
        <ConMigas
          tramos={[
            {
              texto: texto({}, "fiscal.pantalla.config_titulo"),
              href: RUTAS_DE_CONFIGURACION.lista,
            },
            {
              texto: texto({}, "fiscal.pantalla.config_puntos_de_venta"),
              href: RUTAS_DE_CONFIGURACION.puntosDeVenta,
            },
          ]}
        >
          <TraerDesdeArca
            armado={armarTraerDesdeArca(deArca.dato)}
            emisorId={puntos.dato.emisorId}
            sucursales={sucursales.dato.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
            crear={crearPuntoDeVentaAccion}
            rutaDelCertificado={RUTAS_DE_CONFIGURACION.certificado}
            oferta={acciones.agregar}
          />
        </ConMigas>
      );
    },
  );
}
