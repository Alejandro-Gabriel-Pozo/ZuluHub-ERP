import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasCerradasSinConsumo } from "../../../../../../servidor/cerradas-sin-consumo";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLasCerradas } from "../../../../../../ui/plantillas/salon/modelo-de-cerradas-sin-consumo";
import { PantallaDeCerradasSinConsumo } from "../../../../../../ui/plantillas/salon/PantallaDeCerradasSinConsumo";

// `/salon/cerradas-sin-consumo?desde=&hasta=`: las cuentas cerradas sin consumo por jornada y persona de la sucursal de trabajo (DEC-SAL-021). El permiso (`salon.cerrar_sin_consumo`), la perilla y el módulo los decide la consulta.
export default async function PaginaDeCerradasSinConsumo({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { desde, hasta } = await searchParams;
  return pantallaDeOperacion(
    { titulo: "salon.texto.mesa_cerrar_sin_consumo" },
    async ({ contexto }) => {
      const respuesta = await cargarLasCerradasSinConsumo(contexto, {
        desde: typeof desde === "string" ? desde : undefined,
        hasta: typeof hasta === "string" ? hasta : undefined,
      });
      return (
        <PantallaDeCerradasSinConsumo
          cerradas={respuesta.ok ? armarLasCerradas(respuesta.dato) : null}
          error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
        />
      );
    },
  );
}
