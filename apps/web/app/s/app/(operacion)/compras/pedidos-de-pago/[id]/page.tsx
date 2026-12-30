import { pantallaDeOperacion, conTitulo } from "../../../../../../../pantallas/operacion";
import {
  cargarElPedidoDePago,
  puedeAnularPedidos,
  puedeEnviarLosDatos,
  puedeReenviarPedidos,
} from "../../../../../../../servidor/pedidos-de-pago";
import { BotonDeReenviarPedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/BotonDeReenviarPedido.cliente";
import { puedeElegirElDestinatario } from "../../../../../../../servidor/pedir-pago";
import { EnlaceDeAccion } from "../../../../../../../ui/componentes/EnlaceDeAccion";
import {
  RUTA_DEL_DESTINATARIO_DE_PEDIDOS,
  rutaParaActualizarElPedido,
  rutaDelPdfDelPedido,
} from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { HojaDeAnularPedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente";
import { HojaDeCerrarPedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/HojaDeCerrarPedido.cliente";
import { PantallaDeDetalleDePedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/PantallaDeDetalleDePedido";
import { textosDePedidos } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos";
import {
  anularPedidoDesdeSuFichaAccion,
  cerrarPedidoAccion,
  marcarPorOtroMedioAccion,
  enviarDatosDeTransferenciaAccion,
  reenviarPedidoAccion,
  reintentarAvisoAccion,
} from "../../../../acciones-de-pedidos-de-pago";

// `/compras/pedidos-de-pago/[id]`: el detalle de un pedido. El id es lo único que viene de la dirección: la empresa y el permiso los decide el servidor. «Anular» y «Cerrar pedido» se ofrecen con el permiso de anular; «Anular», solo si el correo falló (DEC-COM-214), rebotó o el pedido quedó para resolver; «Reenviar», solo si rebotó.
export default async function PaginaDelPedidoDePago({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "roles.accion.pedidos_de_pago.ver", actual: "pedidos-de-pago" },
    async ({ contexto }) => {
      const pedido = await cargarElPedidoDePago(contexto, id);
      if (!pedido.ok) return <ErrorDelDetalle error={pedido.error} />;
      const textos = textosDePedidos();
      const puede = await puedeAnularPedidos(contexto);
      const { correo, anulado, cerrado, paraResolver, numeroDeEnvio } = pedido.dato;
      const reenviar =
        correo === "REBOTADO" && !anulado && !cerrado && (await puedeReenviarPedidos(contexto));
      const enviarDatos =
        pedido.dato.faltanLosDatos &&
        !anulado &&
        !cerrado &&
        correo !== "OTRO_MEDIO" &&
        (await puedeEnviarLosDatos(contexto));
      const reintentarAvisos = await puedeReenviarPedidos(contexto);
      // Lo que el sistema no manda (sin correo, o el correo falló) se baja y se marca a mano; bajarlo sirve siempre que no esté anulado.
      const puedeMandarAMano = !anulado && reintentarAvisos;
      const marcar = puedeMandarAMano && (correo === "SIN_ENVIAR" || correo === "FALLO");
      // Se anula lo que no llegó o no se puede pagar así (la cuenta que salió tiene un problema o la reemplazaron): libera sus facturas para volver a pedir.
      const anulable =
        !anulado &&
        (correo === "FALLO" || correo === "REBOTADO" || correo === "SIN_ENVIAR" || paraResolver);
      // El correo no salió porque después se pagó algo (DEC-COM-282): se ofrece rehacerlo con el importe al día. El servidor vuelve a decidir.
      const actualizable =
        puede &&
        reintentarAvisos &&
        !anulado &&
        correo === "FALLO" &&
        pedido.dato.envios.at(-1)?.causa === "DEUDA_CAMBIADA";
      return conTitulo(
        pedido.dato.etiqueta,
        <PantallaDeDetalleDePedido
          pedido={pedido.dato}
          textos={textos}
          reintentar={
            reintentarAvisos
              ? (avisoId) => (
                  <BotonDeReenviarPedido
                    accion={reintentarAvisoAccion.bind(null, id, avisoId)}
                    texto={textos.reenviar}
                    trasEnviar={textos.sinEnviar}
                  />
                )
              : undefined
          }
          acciones={
            <>
              {puedeMandarAMano ? (
                <EnlaceDeAccion href={rutaDelPdfDelPedido(id)} variante="secundaria">
                  {textos.descargar}
                </EnlaceDeAccion>
              ) : null}
              {actualizable ? (
                <EnlaceDeAccion href={rutaParaActualizarElPedido(pedido.dato.proveedorId, id)}>
                  {textos.actualizarElImporte}
                </EnlaceDeAccion>
              ) : null}
              {marcar ? (
                <BotonDeReenviarPedido
                  accion={marcarPorOtroMedioAccion.bind(null, id)}
                  texto={textos.marcarPorOtroMedio}
                />
              ) : null}
              {enviarDatos ? (
                <BotonDeReenviarPedido
                  accion={enviarDatosDeTransferenciaAccion.bind(null, id)}
                  texto={textos.enviarDatos}
                  trasEnviar={textos.sinEnviar}
                />
              ) : null}
              {correo === "REBOTADO" && !anulado && (await puedeElegirElDestinatario(contexto)) ? (
                <EnlaceDeAccion href={RUTA_DEL_DESTINATARIO_DE_PEDIDOS} variante="secundaria">
                  {textos.elegirDestinatario}
                </EnlaceDeAccion>
              ) : null}
              {reenviar ? (
                <BotonDeReenviarPedido
                  accion={reenviarPedidoAccion.bind(null, id, numeroDeEnvio)}
                  texto={textos.reenviar}
                />
              ) : null}
              {puede && anulable ? (
                <HojaDeAnularPedido
                  accion={anularPedidoDesdeSuFichaAccion.bind(null, id)}
                  textos={{
                    anular: textos.anular,
                    motivo: textos.motivo,
                    cancelar: textos.cancelar,
                    cerrar: textos.cerrarHoja,
                  }}
                />
              ) : null}
              {puede && !cerrado ? (
                <HojaDeCerrarPedido
                  accion={cerrarPedidoAccion.bind(null, id)}
                  textos={{
                    cerrarPedido: textos.cerrarPedido,
                    cancelar: textos.cancelar,
                    cerrarHoja: textos.cerrarHoja,
                  }}
                />
              ) : null}
            </>
          }
        />,
      );
    },
  );
}
