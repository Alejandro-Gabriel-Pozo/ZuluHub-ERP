import type { ContextoOperativo } from "../contexto/contexto";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  bloqueosDeLaSucursal,
  habitacionesDeLaSucursal,
  tiposDeLaSucursal,
  type DependenciasDeReservasWeb,
} from "./reservas-web-listas";

/**
 * Las comprobaciones de que lo pedido es de la sucursal de trabajo (un tipo, una habitación o un bloqueo de otra sucursal o de otra empresa es indistinguible de uno que no existe: el
 * genérico), comunes a las acciones de `reservas-web.ts` y de `bloqueos-web.ts`. Si la lista no se puede leer, sale el error de la lectura (el motivo del guard, por ejemplo).
 */

/** ¿El tipo es de la sucursal? Si la lista no se puede leer, sale el error de la lectura (el motivo del guard, por ejemplo). */
export async function esTipoDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  tipoId: string,
): Promise<Resultado<boolean, unknown>> {
  const tipos = await tiposDeLaSucursal(d, contexto, sucursalId);
  return tipos.ok ? ok(tipos.valor.some((t) => t.tipo.id === tipoId)) : tipos;
}

export async function esHabitacionDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  habitacionId: string,
): Promise<Resultado<boolean, unknown>> {
  const habitaciones = await habitacionesDeLaSucursal(d, contexto, sucursalId);
  return habitaciones.ok
    ? ok(habitaciones.valor.some((h) => h.habitacion.id === habitacionId))
    : habitaciones;
}

/** Corre `hacer` solo si cada comprobación de pertenencia dio «sí»; una que no se pudo leer devuelve su error (el motivo del guard, por ejemplo); un «no», `null` (el genérico). */
export async function siEsDeLaSucursal<S>(
  comprobaciones: readonly (() => Promise<Resultado<boolean, unknown>>)[],
  hacer: () => Promise<Resultado<S, unknown>>,
): Promise<Resultado<S, unknown> | null> {
  for (const comprobacion of comprobaciones) {
    const es = await comprobacion();
    if (!es.ok) return es;
    if (!es.valor) return null;
  }
  return hacer();
}

export async function esBloqueoDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  bloqueoId: string,
): Promise<Resultado<boolean, unknown>> {
  const bloqueos = await bloqueosDeLaSucursal(d, contexto, sucursalId);
  return bloqueos.ok ? ok(bloqueos.valor.some((b) => b.bloqueo.id === bloqueoId)) : bloqueos;
}

/** ¿Cada habitación pedida es de la sucursal? Se lee la lista UNA vez (una reserva lleva hasta veinte). Si la lista no se puede leer, sale el error de la lectura. */
export async function sonHabitacionesDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  habitacionIds: readonly string[],
): Promise<Resultado<boolean, unknown>> {
  const habitaciones = await habitacionesDeLaSucursal(d, contexto, sucursalId);
  if (!habitaciones.ok) return habitaciones;
  const propias = new Set(habitaciones.valor.map((h) => h.habitacion.id));
  return ok(habitacionIds.every((id) => propias.has(id)));
}

/** ¿La estadía es de la sucursal de trabajo? Una de otra sucursal o de otra empresa es indistinguible de una que no existe (el error de la lectura sale como el genérico). Si no se puede leer, sale el error de la lectura. */
export async function esEstadiaDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
): Promise<Resultado<boolean, unknown>> {
  const ficha = await d.consultas().verEstadia(contexto, { estadiaId });
  return ficha.ok ? ok(ficha.valor.estadia.sucursalId === sucursalId) : ficha;
}

/** ¿La reserva es de la sucursal de trabajo? Una de otra sucursal o de otra empresa es indistinguible de una que no existe. Si no se puede leer, sale el error de la lectura. */
export async function esReservaDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  reservaId: string,
): Promise<Resultado<boolean, unknown>> {
  const ficha = await d.consultas().verReserva(contexto, { reservaId });
  return ficha.ok ? ok(ficha.valor.reserva.sucursalId === sucursalId) : ficha;
}
