import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { nuevaClaveDeRevision, paraRevisarDeLaPagina } from "../../../../../servidor/para-revisar";
import { puedeLaAccion } from "../../../../../servidor/permisos-de-la-persona";
import { marcarRevisadaAccion } from "../../acciones-de-revision";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeParaRevisar } from "../../../../../ui/plantillas/para-revisar/PantallaDeParaRevisar";
import { textosDeParaRevisar } from "../../../../../ui/plantillas/para-revisar/textos-de-para-revisar";

// `/para-revisar?sucursal=&antesDe=`: las excepciones de una sucursal (A-94 p.15), solo lectura. Sin datos en la dirección: la sucursal elegida
// en este dispositivo y las más nuevas. El permiso (`para_revisar.ver`) y el alcance los decide la consulta.
const primero = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" ? v : undefined;

export default async function PaginaDeParaRevisar({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sucursal, antesDe } = await searchParams;
  return pantallaDeOperacion(
    { titulo: "para_revisar.titulo", actual: "para-revisar" },
    async ({ contexto }) => {
      const leida = await paraRevisarDeLaPagina(contexto, {
        sucursal: primero(sucursal),
        antesDe: primero(antesDe),
      });
      if (!leida.ok) return <ErrorDelDetalle error={leida.error} />;
      const { pagina, ...filtros } = leida.dato;
      // Solo ayuda a no ofrecer el botón: el servidor vuelve a pedir el permiso al marcar.
      const puedeMarcar = await puedeLaAccion(contexto, "para_revisar.marcar");
      return (
        <PantallaDeParaRevisar
          {...filtros}
          pagina={pagina?.ok ? pagina.dato : null}
          error={pagina?.ok === false ? <ErrorDelDetalle error={pagina.error} /> : null}
          textos={textosDeParaRevisar()}
          marcar={
            puedeMarcar
              ? (id, revisada, numeroVisto) =>
                  marcarRevisadaAccion.bind(
                    null,
                    filtros.sucursalId,
                    id,
                    revisada,
                    numeroVisto,
                    nuevaClaveDeRevision(),
                  )
              : null
          }
        />
      );
    },
  );
}
