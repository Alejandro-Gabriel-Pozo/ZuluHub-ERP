import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLosPedidosDePago } from "../../../../../../servidor/pedidos-de-pago";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeListaDePedidos } from "../../../../../../ui/plantillas/compras/pedidos-de-pago/PantallaDeListaDePedidos";
import { textosDePedidos } from "../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos";

// `/compras/pedidos-de-pago`: los pedidos de pago de la empresa (hasta 100, los más nuevos primero). Solo lectura. Sin permiso o sin alcance sobre todas las sucursales, el genérico.
export default async function PaginaDeLosPedidosDePago() {
  return pantallaDeOperacion(
    { titulo: "roles.accion.pedidos_de_pago.ver", actual: "pedidos-de-pago" },
    async ({ contexto }) => {
      const pedidos = await cargarLosPedidosDePago(contexto);
      if (!pedidos.ok) return <ErrorDelDetalle error={pedidos.error} />;
      return <PantallaDeListaDePedidos pedidos={pedidos.dato} textos={textosDePedidos()} />;
    },
  );
}
