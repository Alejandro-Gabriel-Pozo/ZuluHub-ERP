import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLosGastos, puedeRegistrarUnGasto } from "../../../../../../servidor/gastos";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeListaDeGastos } from "../../../../../../ui/plantillas/compras/gastos/PantallaDeListaDeGastos";
import { textosDeGastos } from "../../../../../../ui/plantillas/compras/gastos/textos-de-gastos";

// `/compras/gastos`: los gastos de la empresa (Compras GS-2). Un gasto no tiene recepción ni sucursal propia: se reparte por porcentaje; la lectura exige `gastos.ver` (gerente y administrador) y, hasta GS-3, alcance
// sobre TODAS las sucursales; lo que no se puede mostrar (sin permiso, alcance acotado, cursor mal formado) sale como el genérico: nunca una lista que parezca completa. Los importes llegan solo con `costos.ver`.
// La dirección solo aporta el cursor (`despues`). Sin filtros en la primera versión.
export default async function PaginaDeGastos({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  return pantallaDeOperacion(
    { titulo: "compras.gasto.titulo_lista", actual: "gastos" },
    async ({ contexto }) => {
      const lista = await cargarLosGastos(contexto, parametros);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      return (
        <PantallaDeListaDeGastos
          lista={lista.dato}
          textos={textosDeGastos()}
          puedeRegistrar={await puedeRegistrarUnGasto(contexto)}
        />
      );
    },
  );
}
