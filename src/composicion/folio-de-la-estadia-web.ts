import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { FolioDeLaEstadia } from "../capacidades/experiencia/vista-del-folio";
import type { crearVerElFolio } from "./folio-de-la-estadia";
import { respuestaGenericaDeReservas } from "./errores-de-reservas";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";

export type DependenciasDelFolioWeb = Pick<DependenciasDeReservasWeb, "respuesta"> &
  Readonly<{ folioDeLaEstadia: () => ReturnType<typeof crearVerElFolio> }>;

/** El folio de una estadía de la sucursal de trabajo. Es una LECTURA. */
export async function verElFolioDeLaEstadia(
  d: DependenciasDelFolioWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
): Promise<Respuesta<FolioDeLaEstadia>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const leido = await d.folioDeLaEstadia()(contexto, { estadiaId, sucursalId });
  return leido.ok ? { ok: true, dato: leido.valor } : conError(leido.error, d);
}

/** El folio de varias estadías de la sucursal de trabajo. La que no se pudo leer no sale: nunca se la da por saldada. */
export async function verLosFoliosDeLasEstadias(
  d: DependenciasDelFolioWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaIds: readonly string[],
): Promise<Readonly<Record<string, FolioDeLaEstadia>>> {
  const folios: Record<string, FolioDeLaEstadia> = {};
  // De a una: cada lectura abre su transacción.
  for (const estadiaId of estadiaIds) {
    const leido = await verElFolioDeLaEstadia(d, contexto, sucursalId, estadiaId);
    if (leido.ok) folios[estadiaId] = leido.dato;
  }
  return folios;
}
