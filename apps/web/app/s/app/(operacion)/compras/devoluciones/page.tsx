import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLasDevoluciones,
  puedeDevolver,
} from "../../../../../../servidor/devoluciones-al-proveedor";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeListaDeDevoluciones } from "../../../../../../ui/plantillas/compras/devoluciones/PantallaDeListaDeDevoluciones";
import { textosDeDevoluciones } from "../../../../../../ui/plantillas/compras/devoluciones/textos-de-devoluciones";

// `/compras/devoluciones`: las devoluciones al proveedor de la sucursal elegida en este dispositivo (captura `compras-devolver-al-proveedor.png`). La sucursal la fija el servidor y la lectura exige
// `devoluciones_a_proveedor.ver`; lo que no se puede mostrar (sin sucursal, sin permiso, cursor mal formado) sale como el genérico: nunca una lista que parezca completa. La dirección solo aporta el cursor (`despues`).
export default async function PaginaDeDevoluciones({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  return pantallaDeOperacion(
    { titulo: "compras.devolucion_proveedor.titulo_lista", actual: "devoluciones-al-proveedor" },
    async ({ contexto }) => {
      const lista = await cargarLasDevoluciones(contexto, parametros);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      return (
        <PantallaDeListaDeDevoluciones
          lista={lista.dato}
          textos={textosDeDevoluciones()}
          puedeDevolver={await puedeDevolver(contexto)}
        />
      );
    },
  );
}
