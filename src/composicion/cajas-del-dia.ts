import type { ContextoOperativo } from "../contexto/contexto";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import type { Web } from "./web";

/**
 * Las cajas que trabajaron una jornada, cada una con UNA sesión (la última): de ella sale la sucursal y la caja de una «diferencia de jornada cerrada» (DEC-CAJ-115). Si una caja tuvo dos turnos, la
 * diferencia se anota contra el último: la diferencia no mueve el efectivo de ninguna sesión, solo dice en qué caja y medio se vio.
 */
export async function cajasDelDia(
  consultas: Pick<ReturnType<Web["consultasDeCaja"]>, "sesionesDeLaJornada">,
  contexto: ContextoOperativo,
  entrada: Readonly<{ sucursalId: string; fechaDeNegocio: string }>,
): Promise<Resultado<readonly Readonly<{ sesionId: string; cajaNombre: string }>[], unknown>> {
  const leidas = await consultas.sesionesDeLaJornada(contexto, entrada);
  if (!leidas.ok) return leidas;
  // Vienen de la más vieja a la más nueva: la última de cada caja pisa a las anteriores.
  const porCaja = new Map(leidas.valor.sesiones.map((f) => [f.sesion.cajaId, f.sesion]));
  return ok([...porCaja.values()].map((s) => ({ sesionId: s.id, cajaNombre: s.cajaNombre })));
}
