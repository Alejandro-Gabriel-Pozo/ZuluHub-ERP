import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasCortesias } from "../../../../../../servidor/cortesias-de-reservas";
import { pantallasVisiblesDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLasCortesias } from "../../../../../../ui/plantillas/reservas/modelo-de-cortesias";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-pestanas";
import { PantallaDeCortesias } from "../../../../../../ui/plantillas/reservas/PantallaDeCortesias";

// `/reservas/cortesias?desde=&hasta=`: las noches sin cargo por jornada y persona de la sucursal de trabajo (DEC-RES-058 y 065). El permiso (`estadias.dar_cortesia`) y el módulo los decide la consulta.
export default async function PaginaDeCortesias({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { desde, hasta } = await searchParams;
  return pantallaDeOperacion({ titulo: "cierre.control.cortesias" }, async ({ contexto }) => {
    const respuesta = await cargarLasCortesias(contexto, {
      desde: typeof desde === "string" ? desde : undefined,
      hasta: typeof hasta === "string" ? hasta : undefined,
    });
    return (
      <PantallaDeCortesias
        cortesias={respuesta.ok ? armarLasCortesias(respuesta.dato) : null}
        pestanas={armarLasPestanas("cortesias", await pantallasVisiblesDeReservas(contexto))}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
