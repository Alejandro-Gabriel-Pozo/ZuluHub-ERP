import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  ofertasDeReservas,
  pantallasVisiblesDeReservas,
} from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLasCamas } from "../../../../../../servidor/armados-de-reservas";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { armarLasCamas } from "../../../../../../ui/plantillas/reservas/modelo-de-camas";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-reservas";
import { PantallaDeCamas } from "../../../../../../ui/plantillas/reservas/PantallaDeCamas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  cambiarEstadoDeLaCamaAccion,
  crearCamaAccion,
  editarCamaAccion,
} from "../../../acciones-de-reservas";

// `/reservas/camas` (maqueta v3 del dueño, DEC-RES-040): el catálogo de camas de la EMPRESA (no de una sucursal). La empresa y la persona las pone el servidor. El permiso (`camas.ver`) y el módulo
// los decide la consulta; cada botón sale solo con el permiso de su acción. La clave de cada cama nueva se crea en el servidor por cada vista y viaja ligada con `.bind`: un doble clic o un
// reintento son una sola cama; editar y activar o desactivar llevan la versión que se vio.
export default async function PaginaDeCamas() {
  return pantallaDeOperacion({ titulo: "reservas.camas.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLasCamas(contexto);
    const lista = respuesta.ok
      ? armarLasCamas(respuesta.dato, await ofertasDeReservas(contexto))
      : null;
    return (
      <PantallaDeCamas
        lista={lista}
        pestanas={armarLasPestanas("camas", await pantallasVisiblesDeReservas(contexto))}
        nuevaClave={nuevaClaveDeReservas}
        acciones={{
          crear: (clave) => crearCamaAccion.bind(null, clave),
          editar: (id, version) => editarCamaAccion.bind(null, id, version),
          cambiarEstado: (id, version, activa) =>
            cambiarEstadoDeLaCamaAccion.bind(null, id, version, activa),
        }}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
