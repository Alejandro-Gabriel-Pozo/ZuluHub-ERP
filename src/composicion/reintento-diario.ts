import type { EmpresaId } from "../primitivas/identificadores/marca";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { TrabajoNuevo, TrabajosReencolables } from "../puertos/trabajos";

/**
 * Un trabajo que quedó FALLIDO no vuelve a correr (su clave ya existe). Esto lo encola de nuevo con la fecha de Argentina en la clave: como mucho UNA vez por día, y nunca mientras haya uno sin terminar.
 * Correrlo dos veces a la vez deja uno solo (la única de la cola). Devuelve si encoló. No afloja nada: el manejador vuelve a controlar todo.
 */
export async function reintentarPorDia(
  trabajos: TrabajosReencolables,
  ahora: Date,
  nuevo: TrabajoNuevo & Readonly<{ empresaId: EmpresaId }>,
): Promise<boolean> {
  const previos = await trabajos.conPrefijo(nuevo.empresaId, nuevo.claveDeIdempotencia);
  const vivo = previos.some((t) => t.estado === "PENDIENTE" || t.estado === "EN_CURSO");
  if (vivo || !previos.some((t) => t.estado === "FALLIDO")) return false;
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) throw new RangeError("no se pudo calcular el día de Argentina");
  const claveDeIdempotencia = `${nuevo.claveDeIdempotencia}:${hoy.valor}`;
  return (await trabajos.encolar({ ...nuevo, claveDeIdempotencia })) === "ENCOLADO";
}
