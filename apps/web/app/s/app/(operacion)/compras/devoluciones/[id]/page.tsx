import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  accionesDeLasDevoluciones,
  cargarLaFichaDeDevolucion,
} from "../../../../../../../servidor/devoluciones-al-proveedor";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeDetalleDeDevolucion } from "../../../../../../../ui/plantillas/compras/devoluciones/PantallaDeDetalleDeDevolucion";
import { textosDeDevoluciones } from "../../../../../../../ui/plantillas/compras/devoluciones/textos-de-devoluciones";
import { anularDevolucionAccion } from "../../../../acciones-de-devoluciones-al-proveedor";

// `/compras/devoluciones/[id]`: el detalle de una devolución. El id es lo único que viene de la URL: la empresa, la persona y el alcance de sucursal los decide el servidor. Un id mal escrito, de otra empresa
// o de otra sucursal sale igual que uno que no existe (el genérico). «Anular devolución» se ofrece solo con la devolución confirmada y el permiso (gerente y administrador); el servidor lo vuelve a verificar al
// actuar; la devolución la liga la página con `.bind`.
export default async function PaginaDelDetalleDeDevolucion({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.devolucion_proveedor.titulo_lista", actual: "devoluciones-al-proveedor" },
    async ({ contexto }) => {
      const ficha = await cargarLaFichaDeDevolucion(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      const textos = textosDeDevoluciones();
      return conTitulo(
        `${textos.devolucion} ${String(ficha.dato.numero)}`,
        <PantallaDeDetalleDeDevolucion
          ficha={ficha.dato}
          textos={textos}
          acciones={await accionesDeLasDevoluciones(contexto)}
          accionDeAnular={anularDevolucionAccion.bind(null, ficha.dato.devolucionId)}
        />,
      );
    },
  );
}
