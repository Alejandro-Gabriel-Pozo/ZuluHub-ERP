import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarElDestinatarioDePedidos } from "../../../../../../../servidor/destinatario-de-pedidos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDelDestinatario } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/FormularioDelDestinatario.cliente";
import { textosDelDestinatario } from "../../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-del-destinatario";
import { guardarDestinatarioAccion } from "../../../../acciones-de-destinatario-de-pedidos";

// `/compras/pedidos-de-pago/destinatario`: «Elegir a quién se piden los pagos» (pedido de pago a Administración). La dirección y el botón «Guardar». Sin permiso o sin alcance sobre todas las sucursales la lectura
// rechaza y se ve el genérico. No lleva nada de la dirección del navegador: la empresa y la persona las decide el servidor.
export default async function PaginaDelDestinatarioDePedidos() {
  return pantallaDeOperacion(
    {
      titulo: "roles.accion.pedidos_de_pago.configurar",
      actual: "destinatario-de-pedidos",
    },
    async ({ contexto }) => {
      const vigente = await cargarElDestinatarioDePedidos(contexto);
      if (!vigente.ok) return <ErrorDelDetalle error={vigente.error} />;
      return (
        <FormularioDelDestinatario
          direccion={vigente.dato.direccion}
          textos={textosDelDestinatario()}
          accion={guardarDestinatarioAccion}
        />
      );
    },
  );
}
