import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { accionesDeLaOrden, cargarLasOrdenes } from "../../../../../../servidor/ordenes";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeListaDeOrdenes } from "../../../../../../ui/plantillas/compras/ordenes/PantallaDeListaDeOrdenes";
import { textosDeOrdenes } from "../../../../../../ui/plantillas/compras/ordenes/textos-de-ordenes";

// `/compras/ordenes`: las órdenes de compra dentro del alcance de la persona (maqueta `orden.html`, estado `lista`). Lo que la persona ve lo decide el servidor (la consulta exige `ordenes_de_compra.ver` y
// filtra por empresa y por sucursales); lo que no se puede mostrar (sin permiso, cursor mal formado) sale como el genérico: nunca una lista que parezca completa. La dirección solo aporta el cursor (`despues`).
export default async function PaginaDeOrdenes({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  return pantallaDeOperacion(
    { titulo: "compras.orden.ordenes_de_compra", actual: "ordenes-de-compra" },
    async ({ contexto }) => {
      const lista = await cargarLasOrdenes(contexto, parametros);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      return (
        <PantallaDeListaDeOrdenes
          lista={lista.dato}
          textos={textosDeOrdenes()}
          puedeCrear={(await accionesDeLaOrden(contexto)).crear}
        />
      );
    },
  );
}
