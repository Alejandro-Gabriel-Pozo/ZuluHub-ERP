import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  ofertasDeReservas,
  pantallasVisiblesDeReservas,
} from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLosArmados } from "../../../../../../servidor/armados-de-reservas";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { armarLosArmados } from "../../../../../../ui/plantillas/reservas/modelo-de-armados";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-reservas";
import { PantallaDeArmados } from "../../../../../../ui/plantillas/reservas/PantallaDeArmados";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  cambiarEstadoDelArmadoAccion,
  crearArmadoAccion,
  editarArmadoAccion,
} from "../../../acciones-de-reservas";

// `/reservas/armados` (maqueta v3 del dueño, DEC-RES-040): el catálogo de armados de la EMPRESA (no de una sucursal), con sus camas y en cuántas habitaciones se admite cada uno. La empresa y la
// persona las pone el servidor. El permiso (`armados.ver`) y el módulo los decide la consulta; cada botón sale solo con el permiso de su acción. La clave de cada armado nuevo se crea en el
// servidor por cada vista y viaja ligada con `.bind`: un doble clic o un reintento son un solo armado; editar y activar o desactivar llevan la versión que se vio.
export default async function PaginaDeArmados() {
  return pantallaDeOperacion({ titulo: "reservas.armados.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLosArmados(contexto);
    const lista = respuesta.ok
      ? armarLosArmados(respuesta.dato, await ofertasDeReservas(contexto))
      : null;
    return (
      <PantallaDeArmados
        lista={lista}
        pestanas={armarLasPestanas("armados", await pantallasVisiblesDeReservas(contexto))}
        nuevaClave={nuevaClaveDeReservas}
        acciones={{
          crear: (clave) => crearArmadoAccion.bind(null, clave),
          editar: (id, version) => editarArmadoAccion.bind(null, id, version),
          cambiarEstado: (id, version, activo) =>
            cambiarEstadoDelArmadoAccion.bind(null, id, version, activo),
        }}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
