import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  ofertasDeReservas,
  pantallasVisiblesDeReservas,
} from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLasHabitaciones, nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-reservas";
import { armarLasHabitaciones } from "../../../../../../ui/plantillas/reservas/modelo-de-habitaciones";
import { PantallaDeHabitaciones } from "../../../../../../ui/plantillas/reservas/PantallaDeHabitaciones";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  cambiarTipoDeHabitacionAccion,
  crearHabitacionAccion,
  darDeBajaHabitacionAccion,
  editarHabitacionAccion,
  reactivarHabitacionAccion,
} from "../../../acciones-de-reservas";

// `/reservas/habitaciones` (PR-RES-1, maqueta aprobada: DEC-RES-030): las habitaciones de la sucursal con la que se trabaja, también las dadas de baja. La empresa, la persona y la sucursal las
// pone el servidor; sin sucursal no se carga nada. El permiso (`habitaciones.ver`) y el módulo los decide la consulta; cada botón sale solo con el permiso de su acción. La clave de cada alta o
// cambio de tipo se crea en el servidor por cada vista y viaja ligada con `.bind`.
export default async function PaginaDeHabitaciones() {
  return pantallaDeOperacion({ titulo: "reservas.habitaciones.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLasHabitaciones(contexto);
    const lista = respuesta.ok
      ? armarLasHabitaciones(respuesta.dato, await ofertasDeReservas(contexto))
      : null;
    return (
      <PantallaDeHabitaciones
        lista={lista}
        pestanas={armarLasPestanas("habitaciones", await pantallasVisiblesDeReservas(contexto))}
        nuevaClave={nuevaClaveDeReservas}
        acciones={{
          crear: (clave) => crearHabitacionAccion.bind(null, clave),
          editar: (id, version) => editarHabitacionAccion.bind(null, id, version),
          cambiarTipo: (clave, id) => cambiarTipoDeHabitacionAccion.bind(null, clave, id),
          darDeBaja: (id, version) => darDeBajaHabitacionAccion.bind(null, id, version),
          reactivar: (id, version) => reactivarHabitacionAccion.bind(null, id, version),
        }}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
