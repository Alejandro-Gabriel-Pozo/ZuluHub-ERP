import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { Web } from "./web";

/** Los correos de quienes aparecen en un archivo descargado («Registrado por»). Lo usan las exportaciones de compras y de stock: una regla, un lugar. */
export type ConsultasDeCorreos = () => Pick<
  ReturnType<Web["consultasDeIdentidad"]>,
  "personasParaMostrar"
>;

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);
/** Cuántos ids acepta `personasParaMostrar` por pedido (su tope). */
const PERSONAS_POR_PEDIDO = 200;

export async function correosDe(
  consultasDeIdentidad: ConsultasDeCorreos,
  contexto: ContextoOperativo,
  ids: readonly string[],
): Promise<Resultado<ReadonlyMap<string, string>, unknown>> {
  const correos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += PERSONAS_POR_PEDIDO) {
    const r = await consultasDeIdentidad().personasParaMostrar(contexto, {
      ids: ids.slice(i, i + PERSONAS_POR_PEDIDO),
    });
    if (!r.ok) {
      // Sin permiso para ver personas, las celdas salen vacías; cualquier otro fallo (base, entrada) no se esconde.
      if (typeof r.error === "string" && MOTIVOS_DE_RECHAZO.has(r.error)) return ok(new Map());
      return err(r.error);
    }
    for (const [id, correo] of r.valor) correos.set(id, correo);
  }
  return ok(correos);
}
