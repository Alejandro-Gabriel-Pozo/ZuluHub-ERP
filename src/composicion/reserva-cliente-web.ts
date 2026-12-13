import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { leerElPedidoDeVincularLaReserva } from "./entradas-de-la-reserva";
import { accionDeReservas } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esReservaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * Vincular la reserva con un cliente desde «Reserva» (DEC-RES-048): al volver de Clientes con el cliente recién creado, todas las habitaciones de la reserva que aún no tienen cliente quedan con ese.
 * Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next. No agrega reglas: llama al caso de uso `vincularReservaConCliente` (guard `estadias.editar`, todo o nada, idempotente).
 *
 *  - **Nada viene del navegador más que los dos ids** (la reserva y el cliente), validados como identificador; la empresa, la persona y la sucursal las pone el servidor. Una reserva de otra sucursal o de
 *    otra empresa, o que no existe, sale como el genérico. Sin sucursal de trabajo, el genérico.
 *  - **Límite conocido (aceptado, DEC-RES-048):** la dirección de vuelta (`/reservas/vincular-cliente?reservaId=…&parteId=…`) es un enlace: quien conozca ambos identificadores (no se adivinan) y logre que un
 *    operador con permiso lo abra vincularía esa reserva a ese cliente de la misma empresa; el vínculo se fija una sola vez y queda en la auditoría.
 *  - **Repetir no duplica:** el caso de uso devuelve `yaEstaba` sin escribir ni auditar.
 */

export type ResultadoDeVincularLaReserva = Readonly<{ reservaId: string; yaEstaba: boolean }>;

export function vincularLaReservaConElCliente(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeVincularLaReserva>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeVincularLaReserva,
    (p) =>
      siEsDeLaSucursal([() => esReservaDeLaSucursal(d, contexto, sucursalId, p.reservaId)], () =>
        d.casosDeUso().vincularReservaConCliente(contexto, {
          reservaId: p.reservaId,
          parteId: p.parteId,
        }),
      ),
    (s) => ({ reservaId: s.reservaId, yaEstaba: s.yaEstaba }),
  );
}
