import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../../servidor/ofertas-de-reservas";
import { cargarLaTarifa } from "../../../../../../../servidor/tarifas-de-reservas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLaTarifa } from "../../../../../../../ui/plantillas/reservas/modelo-de-tarifas";
import { PantallaDeLaTarifa } from "../../../../../../../ui/plantillas/reservas/PantallaDeLaTarifa";
import { RUTA_DE_TARIFAS } from "../../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import {
  editarTarifaAccion,
  pausarTarifaAccion,
  reactivarTarifaAccion,
} from "../../../../acciones-de-tarifas";

// `/reservas/tarifas/tarifa?id=<tarifa>` (maqueta aprobada: DEC-RES-077). De la dirección solo viene el id: uno mal escrito, inexistente o de otra sucursal u otra empresa sale como el genérico,
// sin datos. La versión que se vio viaja ligada: si otra persona cambió la tarifa, el servidor lo dice y no pisa nada.
export default async function PaginaDeLaTarifa({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await searchParams;
  return pantallaDeOperacion({ titulo: "reservas.tarifas.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaTarifa(contexto, typeof id === "string" ? id : "");
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const tarifa = armarLaTarifa(
      respuesta.dato,
      await ofertasDeReservas(contexto),
      RUTA_DE_TARIFAS,
    );
    return (
      <PantallaDeLaTarifa
        tarifa={tarifa}
        acciones={{
          editar: editarTarifaAccion.bind(null, tarifa.id, tarifa.version),
          cambiarEstado: (reactivar) =>
            (reactivar ? reactivarTarifaAccion : pausarTarifaAccion).bind(
              null,
              tarifa.id,
              tarifa.version,
            ),
        }}
      />
    );
  });
}
