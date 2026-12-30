import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cortesiasDeVentasDeLaPagina } from "../../../../../../servidor/cortesias-de-ventas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeCortesiasDeVentas } from "../../../../../../ui/plantillas/cortesias/PantallaDeCortesiasDeVentas";
import { textosDeCortesias } from "../../../../../../ui/plantillas/cortesias/textos-de-cortesias";

// `/ventas/cortesias?sucursal=&desde=&hasta=`: lo regalado por usuario y día en una sucursal (DEC-VEN-182), solo lectura. Sin datos en la dirección: la sucursal elegida en este dispositivo y los últimos 30 días. El permiso
// (`informe_de_cortesias.ver`), el alcance y el tope del período los decide la consulta.
const primero = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" ? v : undefined;

export default async function PaginaDeCortesiasDeVentas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sucursal, desde, hasta } = await searchParams;
  return pantallaDeOperacion(
    { titulo: "cierre.control.cortesias", actual: "cortesias-de-ventas" },
    async ({ contexto }) => {
      const pagina = await cortesiasDeVentasDeLaPagina(contexto, {
        sucursal: primero(sucursal),
        desde: primero(desde),
        hasta: primero(hasta),
      });
      if (!pagina.ok) return <ErrorDelDetalle error={pagina.error} />;
      const { cortesias, ...filtros } = pagina.dato;
      return (
        <PantallaDeCortesiasDeVentas
          {...filtros}
          cortesias={cortesias?.ok ? cortesias.dato : null}
          error={cortesias?.ok === false ? <ErrorDelDetalle error={cortesias.error} /> : null}
          textos={textosDeCortesias()}
        />
      );
    },
  );
}
