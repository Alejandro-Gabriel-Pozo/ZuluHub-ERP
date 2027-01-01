import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasCuentasAbiertas } from "../../../../../../servidor/cuentas-abiertas-de-reservas";
import { pantallasVisiblesDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarLasCuentasAbiertas,
  cursorDeLaDireccion,
} from "../../../../../../ui/plantillas/reservas/modelo-de-cuentas-abiertas";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-pestanas";
import { PantallaDeCuentasAbiertas } from "../../../../../../ui/plantillas/reservas/PantallaDeCuentasAbiertas";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/reservas/cuentas-abiertas`: las estadías de la sucursal de trabajo que salieron y cuya cuenta sigue abierta. El permiso (`folios.ver`) y el módulo los decide la consulta.
export default async function PaginaDeCuentasAbiertas({ searchParams }: PropsDePagina) {
  const despuesDe = cursorDeLaDireccion(await searchParams);
  return pantallaDeOperacion(
    { titulo: "reservas.cuentas_abiertas.titulo" },
    async ({ contexto }) => {
      const respuesta = await cargarLasCuentasAbiertas(contexto, despuesDe);
      return (
        <PantallaDeCuentasAbiertas
          cuentas={
            respuesta.ok ? armarLasCuentasAbiertas(respuesta.dato, despuesDe === undefined) : null
          }
          pestanas={armarLasPestanas(
            "cuentasAbiertas",
            await pantallasVisiblesDeReservas(contexto),
          )}
          error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
        />
      );
    },
  );
}
