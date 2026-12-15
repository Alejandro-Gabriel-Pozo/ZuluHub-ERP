import { pantallaDeOperacion, conTitulo } from "../../../../../../../pantallas/operacion";
import { accionesDeLaOrden, cargarLaFichaDeOrden } from "../../../../../../../servidor/ordenes";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeDetalleDeOrden } from "../../../../../../../ui/plantillas/compras/ordenes/PantallaDeDetalleDeOrden";
import { textosDeOrdenes } from "../../../../../../../ui/plantillas/compras/ordenes/textos-de-ordenes";
import { anularOrdenAccion, pedirOrdenAccion } from "../../../../acciones-de-ordenes";

// `/compras/ordenes/[id]`: el detalle de una orden (maqueta `orden.html`, estados «Borrador», «Pedida», «Cerrada» y «Anulada»). El id es lo único que viene de la URL: la empresa, la persona y el alcance de
// sucursales los decide el servidor. Un id mal escrito, de otra empresa o fuera del alcance sale igual que uno que no existe (el genérico). «Pedir» y «Anular» se ofrecen según el estado y el permiso (gerente y
// administrador) y el servidor los vuelve a verificar al actuar; la orden la liga la página con `.bind`.
export default async function PaginaDelDetalleDeOrden({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.orden.ordenes_de_compra", actual: "ordenes-de-compra" },
    async ({ contexto }) => {
      const ficha = await cargarLaFichaDeOrden(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      const textos = textosDeOrdenes();
      return conTitulo(
        ficha.dato.numero === null
          ? textos.borrador
          : `${textos.orden} ${String(ficha.dato.numero)}`,
        <PantallaDeDetalleDeOrden
          ficha={ficha.dato}
          textos={textos}
          acciones={await accionesDeLaOrden(contexto)}
          accionDePedir={pedirOrdenAccion.bind(null, ficha.dato.ordenId)}
          accionDeAnular={anularOrdenAccion.bind(null, ficha.dato.ordenId)}
        />,
      );
    },
  );
}
