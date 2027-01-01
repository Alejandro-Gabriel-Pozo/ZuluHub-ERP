import { esPorHora, terminado } from "../dominio/bloqueos";
import type { Bloqueo } from "../persistencia/repositorio-de-bloqueos";

/** Lo que las consultas necesitan de las reglas de los bloqueos (no importan el dominio). */
export { estadoAlEntrar, type EstadoAlEntrar } from "../dominio/bloqueos";

/** Cómo figura un bloqueo en la lista: levantado, terminado (uno de hora que llegó a su fin) o vigente. */
export function estadoEnLaLista(
  b: Bloqueo,
  hoy: string,
  ahora: Date,
): "VIGENTE" | "LEVANTADO" | "TERMINADO" {
  if (b.levantadoDesde !== null) return "LEVANTADO";
  return esPorHora(b) && terminado(b, hoy, ahora) ? "TERMINADO" : "VIGENTE";
}
