import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { rutaDeLaReserva } from "../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import { VincularClienteYVolver } from "../../../../../../ui/plantillas/reservas/VincularClienteYVolver.cliente";
import { vincularReservaConClienteAccion } from "../../../acciones-de-reservas";

const UNO = (valor: string | string[] | undefined): string =>
  typeof valor === "string" ? valor : "";

// `/reservas/vincular-cliente?reservaId=<uuid>&parteId=<uuid>` (DEC-RES-048): a donde vuelve Clientes después de crear el cliente del huésped. Ejecuta UNA vez la acción que vincula con ese cliente todas las
// habitaciones de la reserva que aún no tienen uno (idempotente) y lleva a la ficha. De la dirección solo vienen los dos ids; la acción los valida como identificadores y el servidor decide el permiso, la
// empresa y la sucursal. Límite aceptado (DEC-RES-048): quien conozca ambos identificadores (no se adivinan) y consiga que un operador abra el enlace vincula esa reserva a ese cliente de la MISMA empresa,
// una sola vez y con constancia en la auditoría. La ficha de destino se arma solo con el id de la reserva; nada del navegador se usa como dirección.
export default async function PaginaDeVincularCliente({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const reservaId = UNO(params["reservaId"]);
  const parteId = UNO(params["parteId"]);
  return pantallaDeOperacion({ titulo: "reservas.menu.area" }, () => (
    <VincularClienteYVolver
      accion={vincularReservaConClienteAccion.bind(null, reservaId, parteId)}
      destino={rutaDeLaReserva(reservaId)}
      textoDeVolver={texto({}, "ventas.ticket.volver")}
    />
  ));
}
