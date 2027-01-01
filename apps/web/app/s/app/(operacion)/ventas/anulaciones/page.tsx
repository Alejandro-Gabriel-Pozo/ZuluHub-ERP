import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { anulacionesDeLaPagina } from "../../../../../../servidor/anulaciones";
import { seVeElModulo } from "../../../../../../servidor/permisos-de-la-persona";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeAnulaciones } from "../../../../../../ui/plantillas/anulaciones/PantallaDeAnulaciones";
import { textosDeAnulaciones } from "../../../../../../ui/plantillas/anulaciones/textos-de-anulaciones";

// `/ventas/anulaciones?sucursal=&desde=&hasta=`: lo anulado en un período por una sucursal (DEC-IDE-015), solo lectura. Sin datos en la dirección: la sucursal elegida en este dispositivo y los últimos 30 días. El permiso
// (`informe_de_anulaciones.ver`), el alcance y el tope del período los decide la consulta; todo rechazo es el genérico.
const primero = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" ? v : undefined;

export default async function PaginaDeAnulaciones({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sucursal, desde, hasta } = await searchParams;
  return pantallaDeOperacion(
    { titulo: "cierre.control.anulaciones", actual: "anulaciones" },
    async ({ contexto }) => {
      const pagina = await anulacionesDeLaPagina(contexto, {
        sucursal: primero(sucursal),
        desde: primero(desde),
        hasta: primero(hasta),
      });
      if (!pagina.ok) return <ErrorDelDetalle error={pagina.error} />;
      const { informe, ...filtros } = pagina.dato;
      return (
        <PantallaDeAnulaciones
          {...filtros}
          informe={informe?.ok ? informe.dato : null}
          error={informe?.ok === false ? <ErrorDelDetalle error={informe.error} /> : null}
          textos={textosDeAnulaciones(await seVeElModulo(contexto, "salon"))}
        />
      );
    },
  );
}
