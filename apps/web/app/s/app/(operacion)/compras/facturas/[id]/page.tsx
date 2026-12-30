import {
  TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES,
  TIPOS_DE_CONTENIDO_PERMITIDOS,
} from "../../../../../../../../../src/puertos/almacen-de-archivos";
import { anticiposDelComprobante } from "../../../../../../../pantallas/anticipos-del-comprobante";
import { pantallaDeOperacion, conTitulo } from "../../../../../../../pantallas/operacion";
import {
  accionesDeLaFactura,
  cargarElHistorialDeLaFactura,
  cargarLaFichaDeFactura,
  cargarLasSucursalesConNombre,
} from "../../../../../../../servidor/facturas";
import { cargarLoSinConfirmar } from "../../../../../../../servidor/datos-fiscales";
import { cargarLosAdjuntos } from "../../../../../../../servidor/adjuntos-de-factura";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { AdjuntosDeLaFactura } from "../../../../../../../ui/plantillas/compras/adjuntos/AdjuntosDeLaFactura.cliente";
import { textosDeAdjuntos } from "../../../../../../../ui/plantillas/compras/adjuntos/textos-de-adjuntos";
import { HojaDeAnularFactura } from "../../../../../../../ui/plantillas/compras/facturas/HojaDeAnularFactura.cliente";
import { HistorialDeLaFactura } from "../../../../../../../ui/plantillas/compras/facturas/HistorialDeLaFactura";
import { textosDelHistorial } from "../../../../../../../ui/plantillas/compras/facturas/textos-del-historial";
import { PantallaDeDetalleDeFactura } from "../../../../../../../ui/plantillas/compras/facturas/PantallaDeDetalleDeFactura";
import { nombreDeLaFacturaDeLaEmpresa } from "../../../../../../../ui/plantillas/compras/facturas/modelo-de-facturas";
import { textosDeSinConfirmar } from "../../../../../../../ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar";
import { textosDeFacturas } from "../../../../../../../ui/plantillas/compras/facturas/textos-de-facturas";
import { RUTA_DE_FACTURAS } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { textosDeCompras } from "../../../../../../../ui/plantillas/compras/textos-de-compras";
import {
  anularAdjuntoAccion,
  confirmarSubidaDeAdjuntoAccion,
  descargarAdjuntoAccion,
  pedirSubidaDeAdjuntoAccion,
} from "../../../../acciones-de-adjuntos-de-factura";
import { anularPedidoAccion } from "../../../../acciones-de-anular-pedido-de-pago";
import {
  anularConciliacionAccion,
  anularFacturaAccion,
  tomarElCostoAccion,
  corregirElCostoAccion,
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
      // Si los adjuntos no se pueden leer (sin acceso o sin base), el detalle sale igual sin la sección.
      const adjuntos = await cargarLosAdjuntos(contexto, id);
      const puedeAdjuntar = adjuntos.ok && adjuntos.dato.puedeEscribir;
      const pendientes = await cargarLoSinConfirmar(contexto);
      return conTitulo(
        nombreDeLaFacturaDeLaEmpresa(ficha.dato),
        <PantallaDeDetalleDeFactura
          ficha={ficha.dato}
          sinConfirmar={
            pendientes.ok &&
            pendientes.dato.some((x) => x.comprobanteId === ficha.dato.comprobanteId)
              ? textosDeSinConfirmar().titulo
              : undefined
          }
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
          corregirElCosto={corregirElCostoAccion}
          anticipos={await anticiposDelComprobante(
            contexto,
            ficha.dato.comprobanteId,
            `${RUTA_DE_FACTURAS}/${ficha.dato.comprobanteId}`,
          )}
          adjuntos={
            adjuntos.ok ? (
              <AdjuntosDeLaFactura
                adjuntos={adjuntos.dato.adjuntos}
                textos={textosDeAdjuntos()}
                noPermitido={textosDeCompras().noPermitido}
                descargar={descargarAdjuntoAccion}
                {...(puedeAdjuntar
                  ? {
                      escritura: {
                        subida: {
                          pedir: pedirSubidaDeAdjuntoAccion.bind(null, ficha.dato.comprobanteId),
                          confirmar: confirmarSubidaDeAdjuntoAccion,
                        },
                        tamanoMaximo: TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES,
                        aceptar: TIPOS_DE_CONTENIDO_PERMITIDOS.join(","),
                        anular: Object.fromEntries(
                          adjuntos.dato.adjuntos.map((a) => [
                            a.adjuntoId,
                            anularAdjuntoAccion.bind(null, ficha.dato.comprobanteId, a.adjuntoId),
                          ]),
                        ),
                      },
                    }
                  : {})}
              />
            ) : null
          }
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
