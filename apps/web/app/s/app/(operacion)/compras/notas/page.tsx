import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasNotasDeCredito } from "../../../../../../servidor/notas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeListaDeNotas } from "../../../../../../ui/plantillas/compras/notas/PantallaDeListaDeNotas";
import { textosDeNotas } from "../../../../../../ui/plantillas/compras/notas/textos-de-notas";

// `/compras/notas`: las notas de crédito del proveedor de la empresa (maqueta `compra.html`, COM-4). Una nota no tiene sucursal; la lectura exige `notas_de_credito_de_proveedor.ver`; lo que no se puede mostrar (sin permiso,
// cursor mal formado) sale como el genérico: nunca una lista que parezca completa. La dirección solo aporta el cursor (`despues`). Sin filtros en la primera versión.
export default async function PaginaDeLasNotasDeCredito({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  return pantallaDeOperacion(
    { titulo: "compras.factura.notas_de_credito", actual: "notas-de-credito" },
    async ({ contexto }) => {
      const lista = await cargarLasNotasDeCredito(contexto, parametros);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      return <PantallaDeListaDeNotas lista={lista.dato} textos={textosDeNotas()} />;
    },
  );
}
