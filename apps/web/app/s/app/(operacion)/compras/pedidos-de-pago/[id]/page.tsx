import { pantallaDeOperacion, conTitulo } from "../../../../../../../pantallas/operacion";
import {
  cargarElPedidoDePago,
  puedeAnularPedidos,
} from "../../../../../../../servidor/pedidos-de-pago";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { HojaDeAnularPedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente";
import { HojaDeCerrarPedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/HojaDeCerrarPedido.cliente";
import { PantallaDeDetalleDePedido } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/PantallaDeDetalleDePedido";
import { textosDePedidos } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos";
import {
  anularPedidoDesdeSuFichaAccion,
  cerrarPedidoAccion,
} from "../../../../acciones-de-pedidos-de-pago";

// `/compras/pedidos-de-pago/[id]`: el detalle de un pedido. El id es lo único que viene de la dirección: la empresa y el permiso los decide el servidor. «Anular» y «Cerrar pedido» se ofrecen con el permiso de anular; «Anular», solo si el correo falló (DEC-COM-214).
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
      return conTitulo(
        pedido.dato.etiqueta,
        <PantallaDeDetalleDePedido
          pedido={pedido.dato}
          textos={textos}
          acciones={
            puede ? (
              <>
                {pedido.dato.correo !== "FALLO" || pedido.dato.anulado ? null : (
                  <HojaDeAnularPedido
                    accion={anularPedidoDesdeSuFichaAccion.bind(null, id)}
                    textos={{
                      anular: textos.anular,
                      motivo: textos.motivo,
                      cancelar: textos.cancelar,
                      cerrar: textos.cerrarHoja,
                    }}
                  />
                )}
                {pedido.dato.cerrado ? null : (
                  <HojaDeCerrarPedido
                    accion={cerrarPedidoAccion.bind(null, id)}
                    textos={{
                      cerrarPedido: textos.cerrarPedido,
                      aviso: textos.avisoDeCerrar,
                      cancelar: textos.cancelar,
                      cerrarHoja: textos.cerrarHoja,
                    }}
                  />
                )}
              </>
            ) : null
          }
        />,
      );
    },
  );
}
