import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLosBloqueos } from "../../../../../../servidor/bloqueos-de-reservas";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { armarLosBloqueos } from "../../../../../../ui/plantillas/reservas/modelo-de-bloqueos";
import { PantallaDeBloqueos } from "../../../../../../ui/plantillas/reservas/PantallaDeBloqueos";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  cambiarDeHabitacionAccion,
  crearBloqueoAccion,
  levantarBloqueoAccion,
} from "../../../acciones-de-bloqueos-de-reservas";

// `/reservas/bloqueos` (maqueta v6/v7 del dueño, DEC-RES-032 y 034): los bloqueos de la sucursal con la que se trabaja, vigentes y levantados. La empresa, la persona y la sucursal las pone el
// servidor; sin sucursal no se carga nada. El permiso (`bloqueos.ver`) y el módulo los decide la consulta; cada botón sale solo con el permiso de su acción. La clave de cada bloqueo nuevo se
// crea en el servidor por cada vista y viaja ligada con `.bind`: un doble clic o un reintento son un solo bloqueo.
export default async function PaginaDeBloqueos() {
  return pantallaDeOperacion({ titulo: "reservas.bloqueos.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLosBloqueos(contexto);
    const lista = respuesta.ok
      ? armarLosBloqueos(respuesta.dato, await ofertasDeReservas(contexto))
      : null;
    return (
      <PantallaDeBloqueos
        lista={lista}
        nuevaClave={nuevaClaveDeReservas}
        acciones={{
          crear: (clave) => crearBloqueoAccion.bind(null, clave),
          levantar: (bloqueoId) => levantarBloqueoAccion.bind(null, bloqueoId),
          cambiarDeHabitacion: (estadiaId, version) =>
            cambiarDeHabitacionAccion.bind(null, estadiaId, version),
        }}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
