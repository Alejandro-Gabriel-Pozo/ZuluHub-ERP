import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  ofertasDeReservas,
  pantallasVisiblesDeReservas,
} from "../../../../../../servidor/ofertas-de-reservas";
import {
  cargarLosTiposDeHabitacion,
  nuevaClaveDeReservas,
} from "../../../../../../servidor/reservas";
import { armarLosTipos } from "../../../../../../ui/plantillas/reservas/modelo-de-reservas";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-pestanas";
import { PantallaDeTiposDeHabitacion } from "../../../../../../ui/plantillas/reservas/PantallaDeTiposDeHabitacion";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  cambiarCapacidadAccion,
  crearTipoAccion,
  crearTipoDeEmpresaAccion,
  darDeBajaTipoDeEmpresaAccion,
  editarTipoDeEmpresaAccion,
  desactivarTipoAccion,
  editarTipoAccion,
  reactivarTipoAccion,
} from "../../../acciones-de-reservas";

// `/reservas/tipos-de-habitacion` (PR-RES-1, maqueta aprobada: DEC-RES-030): los tipos de la sucursal con la que se trabaja, también los desactivados. La empresa, la persona y la sucursal
// las pone el servidor; sin sucursal no se carga nada. El permiso (`tipos_de_habitacion.ver`) y el módulo los decide la consulta; cada botón sale solo con el permiso de su acción (cierra ante
// la duda). La clave de cada alta se crea en el servidor por cada vista y viaja ligada con `.bind`: un doble clic o un reintento son una sola alta.
export default async function PaginaDeTiposDeHabitacion() {
  return pantallaDeOperacion({ titulo: "reservas.tipos.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLosTiposDeHabitacion(contexto);
    const lista = respuesta.ok
      ? armarLosTipos(respuesta.dato, await ofertasDeReservas(contexto))
      : null;
    return (
      <PantallaDeTiposDeHabitacion
        lista={lista}
        pestanas={armarLasPestanas("tipos", await pantallasVisiblesDeReservas(contexto))}
        nuevaClave={nuevaClaveDeReservas}
        acciones={{
          crear: (clave) => crearTipoAccion.bind(null, clave),
          crearDeEmpresa: (clave) => crearTipoDeEmpresaAccion.bind(null, clave),
          editarDeEmpresa: (id, version) => editarTipoDeEmpresaAccion.bind(null, id, version),
          bajaDeEmpresa: (id, version) => darDeBajaTipoDeEmpresaAccion.bind(null, id, version),
          editar: (tipoId, version) => editarTipoAccion.bind(null, tipoId, version),
          capacidad: (clave, tipoId) => cambiarCapacidadAccion.bind(null, clave, tipoId),
          estado: (tipoId, version, reactivar) =>
            (reactivar ? reactivarTipoAccion : desactivarTipoAccion).bind(null, tipoId, version),
        }}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
