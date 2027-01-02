import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { cargarLosProfesionales } from "../../../../../../servidor/turnos";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLosProfesionales } from "../../../../../../ui/plantillas/turnos/modelo-de-profesionales";
import { PantallaDeProfesionales } from "../../../../../../ui/plantillas/turnos/PantallaDeProfesionales";
import { crearProfesionalAccion, editarProfesionalAccion } from "../../../acciones-de-turnos";

// `/turnos/profesionales`: quién atiende en la sucursal de trabajo. El permiso (`turnos.configurar`) y el módulo los decide la consulta. La clave del alta y la versión de cada fila viajan ligadas
// con `.bind`: un doble clic o un reintento son un solo profesional, y dos personas no se pisan.
export default async function PaginaDeProfesionales() {
  return pantallaDeOperacion({ titulo: "turnos.profesionales.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLosProfesionales(contexto);
    return (
      <PantallaDeProfesionales
        lista={respuesta.ok ? armarLosProfesionales(respuesta.dato) : null}
        nuevaClave={nuevaClaveDeReservas}
        acciones={{
          crear: (clave) => crearProfesionalAccion.bind(null, clave),
          editar: (id, version) => editarProfesionalAccion.bind(null, id, version),
        }}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
