import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLaCargaDeReserva, nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarElFormularioDeReserva,
  avisosDeCargarReserva,
} from "../../../../../../ui/plantillas/reservas/modelo-de-cargar-reserva";
import { PantallaDeCargarReserva } from "../../../../../../ui/plantillas/reservas/PantallaDeCargarReserva";
import {
  consejoDelGrupoAccion,
  crearReservaAccion,
  huespedYaSeAlojoAccion,
} from "../../../acciones-de-reservas";

// `/reservas/cargar-reserva` (maqueta v1 del dueño, DEC-RES-043): carga UNA reserva con varias habitaciones de la sucursal con la que se trabaja, todo o nada. La empresa, la persona y la sucursal las pone
// el servidor; sin sucursal no se carga nada. El permiso de las lecturas (`habitaciones.ver`, `tipos_de_habitacion.ver`, `armados.ver`) y el módulo los deciden ellas; «Guardar» sale solo con `estadias.crear`.
// El id de la reserva y el de cada estadía (una por habitación posible) se crean en el servidor por cada vista y viajan ligados con `.bind`: un doble clic o un reintento son UNA reserva.
export default async function PaginaDeCargarReserva() {
  return pantallaDeOperacion({ titulo: "reservas.cargar_reserva.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaCargaDeReserva(contexto);
    const ofertas = respuesta.ok ? await ofertasDeReservas(contexto) : null;
    const formulario =
      respuesta.ok && ofertas !== null ? armarElFormularioDeReserva(respuesta.dato, ofertas) : null;
    const avisos =
      respuesta.ok && ofertas !== null ? avisosDeCargarReserva(respuesta.dato, ofertas) : [];
    const reservaId = nuevaClaveDeReservas();
    const estadiaIds = Array.from(
      { length: respuesta.ok ? respuesta.dato.maximoDeHabitaciones : 0 },
      nuevaClaveDeReservas,
    );
    return (
      <PantallaDeCargarReserva
        formulario={formulario}
        avisos={avisos}
        accion={crearReservaAccion.bind(null, reservaId, estadiaIds)}
        avisarSiYaSeAlojo={huespedYaSeAlojoAccion}
        consultarElConsejo={consejoDelGrupoAccion}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
