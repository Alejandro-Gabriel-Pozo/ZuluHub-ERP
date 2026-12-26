import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { descargarAdjuntoRecibidoAccion } from "../../../../acciones-de-respuestas-de-pedidos";
import { cargarLasRespuestasDePedidos } from "../../../../../../../servidor/respuestas-de-pedidos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeRespuestas } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/PantallaDeRespuestas";
import { textosDeRespuestas } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-de-respuestas";

// `/compras/pedidos-de-pago/respuestas`: las respuestas por correo a los pedidos de pago (últimos 30 días). Solo lectura. Sin permiso o sin alcance sobre todas las sucursales la lectura rechaza y se ve el genérico.
export default async function PaginaDeLasRespuestasDePedidos() {
  return pantallaDeOperacion(
    { titulo: "compras.pedidos_de_pago.respuestas_titulo", actual: "respuestas-de-pedidos" },
    async ({ contexto }) => {
      const respuestas = await cargarLasRespuestasDePedidos(contexto);
      if (!respuestas.ok) return <ErrorDelDetalle error={respuestas.error} />;
      return (
        <PantallaDeRespuestas
          respuestas={respuestas.dato}
          textos={textosDeRespuestas()}
          descargar={descargarAdjuntoRecibidoAccion}
        />
      );
    },
  );
}
