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
