import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLaReserva } from "../../../../../../servidor/reserva-de-reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import type { AccionDeFormulario } from "../../../../../../ui/patrones/FormularioDeAccion.cliente";
import type { AccionDeLaHabitacion } from "../../../../../../ui/plantillas/reservas/vista-de-la-reserva";
import type { AccionesLigadas } from "../../../../../../ui/plantillas/reservas/AccionesDeLaHabitacion.cliente";
import { armarLaReserva } from "../../../../../../ui/plantillas/reservas/modelo-de-la-reserva";
import { PantallaDeLaReserva } from "../../../../../../ui/plantillas/reservas/PantallaDeLaReserva";
import {
  cancelarEstadiaAccion,
  marcarNoShowAccion,
  registrarEntradaAccion,
  registrarSalidaAccion,
} from "../../../acciones-de-reservas";

/** La acción de servidor de cada botón, ya ligada a su estadía. */
const ligar = (accion: AccionDeLaHabitacion, estadiaId: string): AccionDeFormulario => {
  switch (accion) {
    case "entrada":
      return registrarEntradaAccion.bind(null, estadiaId);
    case "salida":
      return registrarSalidaAccion.bind(null, estadiaId);
    case "no_show":
      return marcarNoShowAccion.bind(null, estadiaId);
    case "cancelar":
      return cancelarEstadiaAccion.bind(null, estadiaId);
  }
};

// `/reservas/reserva?id=<reserva>` (maqueta v1 del dueño, DEC-RES-046): la reserva con el huésped y una tarjeta por habitación; cada una ofrece la entrada, la salida, «No se presentó» y «Cancelar» (con su motivo)
// según su estado y el permiso de ESA acción (una ayuda: el servidor decide al ejecutar). De la dirección solo viene el id de la reserva: uno mal escrito, inexistente o de otra sucursal u otra empresa sale como el
// genérico, sin datos. La empresa, la persona y la sucursal las pone el servidor. Sin dinero. La estadía de cada acción se liga con `.bind`: repetir una acción es inocuo (el caso de uso devuelve lo ya hecho).
export default async function PaginaDeLaReserva({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await searchParams;
  return pantallaDeOperacion({ titulo: "reservas.menu.area" }, async ({ contexto }) => {
    const respuesta = await cargarLaReserva(contexto, typeof id === "string" ? id : "");
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const reserva = armarLaReserva(respuesta.dato, await ofertasDeReservas(contexto));
    const acciones: Record<string, AccionesLigadas> = {};
    for (const t of reserva.habitaciones.tarjetas) {
      const ligadas: Record<string, AccionDeFormulario> = {};
      for (const b of t.botones) ligadas[b.accion] = ligar(b.accion, t.id);
      acciones[t.id] = ligadas;
    }
    return conTitulo(reserva.titulo, <PantallaDeLaReserva reserva={reserva} acciones={acciones} />);
  });
}
