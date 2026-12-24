import { anticiposDelComprobante } from "../../../../../../../pantallas/anticipos-del-comprobante";
import { pantallaDeOperacion, conTitulo } from "../../../../../../../pantallas/operacion";
import {
  accionesDeLaFactura,
  cargarElHistorialDeLaFactura,
  cargarLaFichaDeFactura,
  cargarLasSucursalesConNombre,
} from "../../../../../../../servidor/facturas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { HojaDeAnularFactura } from "../../../../../../../ui/plantillas/compras/facturas/HojaDeAnularFactura.cliente";
import { HistorialDeLaFactura } from "../../../../../../../ui/plantillas/compras/facturas/HistorialDeLaFactura";
import { textosDelHistorial } from "../../../../../../../ui/plantillas/compras/facturas/textos-del-historial";
import { PantallaDeDetalleDeFactura } from "../../../../../../../ui/plantillas/compras/facturas/PantallaDeDetalleDeFactura";
import { nombreDeLaFacturaDeLaEmpresa } from "../../../../../../../ui/plantillas/compras/facturas/modelo-de-facturas";
import { textosDeFacturas } from "../../../../../../../ui/plantillas/compras/facturas/textos-de-facturas";
import { RUTA_DE_FACTURAS } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { textosDeCompras } from "../../../../../../../ui/plantillas/compras/textos-de-compras";
import { anularPedidoAccion } from "../../../../acciones-de-anular-pedido-de-pago";
import {
  anularConciliacionAccion,
  anularFacturaAccion,
  tomarElCostoAccion,
} from "../../../../acciones-de-facturas";

// `/compras/facturas/[id]`: el detalle de una factura de la empresa (maqueta `compra-conciliar.html`, estados «Falta conciliar» y «Conciliada en parte»). El id es lo único que viene de la URL: la empresa, la persona
// y el alcance de sucursal los decide el servidor. Un id mal escrito o de otra empresa sale igual que uno que no existe (el genérico). Lo recibido se muestra solo de las sucursales del alcance. «Conciliar» y
// «Anular conciliación» se ofrecen con el permiso (gerente y administrador); el servidor los vuelve a verificar al actuar; la factura y la conciliación las liga la página con `.bind`.
export default async function PaginaDelDetalleDeFactura({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.factura.titulo_lista", actual: "facturas" },
    async ({ contexto }) => {
      const ficha = await cargarLaFichaDeFactura(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      const acciones = await accionesDeLaFactura(contexto);
      // Si el historial no se puede leer, el detalle sale igual sin él (es solo lectura y no cambia nada de la factura).
      const rastro = await cargarElHistorialDeLaFactura(contexto, id);
      const textos = textosDeFacturas();
      return conTitulo(
        nombreDeLaFacturaDeLaEmpresa(ficha.dato),
        <PantallaDeDetalleDeFactura
          ficha={ficha.dato}
          historial={
            rastro.ok ? (
              <HistorialDeLaFactura
                rastro={rastro.dato}
                textos={textosDelHistorial()}
                {...(acciones.anularPedido
                  ? {
                      anular: {
                        accion: (pedidoId: string) => anularPedidoAccion.bind(null, id, pedidoId),
                        textos: textosDeCompras(),
                      },
                    }
                  : {})}
              />
            ) : null
          }
          textos={textos}
          anular={
            <HojaDeAnularFactura
              accion={anularFacturaAccion.bind(null, ficha.dato.comprobanteId)}
              aviso={textos.avisoDeCostoAlAnular(ficha.dato.productosConCostoTomado)}
              textos={{
                anular: textos.anular,
                titulo: textos.tituloDeAnularFactura,
                motivo: textos.motivo,
                cancelar: textos.cancelar,
                cerrar: textos.cerrar,
              }}
            />
          }
          sucursales={await cargarLasSucursalesConNombre(contexto)}
          acciones={acciones}
          tomarElCosto={tomarElCostoAccion}
          anticipos={await anticiposDelComprobante(
            contexto,
            ficha.dato.comprobanteId,
            `${RUTA_DE_FACTURAS}/${ficha.dato.comprobanteId}`,
          )}
          accionesDeAnular={Object.fromEntries(
            ficha.dato.conciliaciones.map((c) => [
              c.conciliacionId,
              anularConciliacionAccion.bind(null, ficha.dato.comprobanteId, c.conciliacionId),
            ]),
          )}
        />,
      );
    },
  );
}
