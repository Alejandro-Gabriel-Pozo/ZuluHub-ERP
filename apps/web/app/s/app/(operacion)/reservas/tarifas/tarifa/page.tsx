import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../../servidor/ofertas-de-reservas";
import { nuevaClaveDeReservas } from "../../../../../../../servidor/reservas";
import {
  cargarLaTarifa,
  cargarLosProductosParaTarifas,
} from "../../../../../../../servidor/tarifas-de-reservas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLaTarifa } from "../../../../../../../ui/plantillas/reservas/modelo-de-tarifas";
import { PantallaDeLaTarifa } from "../../../../../../../ui/plantillas/reservas/PantallaDeLaTarifa";
import { RUTA_DE_TARIFAS } from "../../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import {
  agregarConceptoAccion,
  agregarReglaAccion,
  agregarTemporadaAccion,
  darDeBajaTemporadaAccion,
  desvincularAccion,
  editarTarifaAccion,
  guardarPreciosAccion,
  pausarTarifaAccion,
  quitarConceptoAccion,
  quitarReglaAccion,
  reactivarTarifaAccion,
  vincularAccion,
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
    const ofertas = await ofertasDeReservas(contexto);
    const productos = ofertas.editarTarifa ? await cargarLosProductosParaTarifas(contexto) : null;
    const tarifa = armarLaTarifa(
      respuesta.dato,
      ofertas,
      RUTA_DE_TARIFAS,
      productos?.ok === true ? productos.dato : [],
    );
    return (
      <PantallaDeLaTarifa
        tarifa={tarifa}
        nuevaClave={nuevaClaveDeReservas}
        accionesDeVinculos={{
          vincular: (clave) => vincularAccion.bind(null, clave, tarifa.id, tarifa.version),
          desvincular: (miembroId, versionDelMiembro) =>
            desvincularAccion.bind(null, tarifa.id, miembroId, versionDelMiembro),
        }}
        acciones={{
          editar: editarTarifaAccion.bind(null, tarifa.id, tarifa.version),
          agregarConcepto: (clave) =>
            agregarConceptoAccion.bind(null, clave, tarifa.id, tarifa.version),
          agregarTemporada: (clave) =>
            agregarTemporadaAccion.bind(null, clave, tarifa.id, tarifa.version),
          darDeBajaTemporada: (temporadaId) =>
            darDeBajaTemporadaAccion.bind(null, tarifa.id, tarifa.version, temporadaId),
          guardarPrecios: (clave, temporadaId) =>
            guardarPreciosAccion.bind(null, clave, tarifa.id, tarifa.version, temporadaId),
          agregarRegla: (claveDeCreacion, temporadaId) =>
            agregarReglaAccion.bind(null, {
              claveDeCreacion,
              tarifaId: tarifa.id,
              versionEsperada: tarifa.version,
              temporadaId,
            }),
          quitarRegla: (claveDeCreacion, temporadaId) =>
            quitarReglaAccion.bind(null, {
              claveDeCreacion,
              tarifaId: tarifa.id,
              versionEsperada: tarifa.version,
              temporadaId,
            }),
          quitarConcepto: (conceptoId) =>
            quitarConceptoAccion.bind(null, tarifa.id, tarifa.version, conceptoId),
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
