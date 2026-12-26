import { sql, type Kysely, type RawBuilder } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { esUuid, lineaId, type LineaId } from "../dominio/identificadores";
import type { VentasDb } from "./esquema";

/**
 * DE QUÉ LÍNEAS VIENE UNA LÍNEA (`linea_copiada`, 0038): ella misma (nivel 0), la que copió, la que copió aquella, y así hasta la original. Vive solo acá.
 *
 * Es el cuerpo de una CTE recursiva `(linea_id, nodo, nivel)` para las líneas que devuelve `semilla` (una columna `id`). Termina sola: cada copia es una
 * línea nueva, así que no hay ciclos, y no lleva tope (anular de a una muchas veces encadena muchas copias).
 */
export const ascendenciaDeCopias = (empresa: EmpresaId, semilla: RawBuilder<unknown>) => sql`
  select s.id, s.id, 0 from (${semilla}) s
  union all
  select a.linea_id, c.linea_origen_id, a.nivel + 1 from ascendencia a
    join linea_copiada c on c.empresa_id = ${empresa} and c.linea_nueva_id = a.nodo`;

/** La línea y todas las que la originaron, de la más cercana a la más lejana. */
export async function ascendenciaDe(
  db: Kysely<VentasDb>,
  empresa: EmpresaId,
  id: LineaId,
): Promise<readonly LineaId[]> {
  if (!esUuid(id)) return [];
  const { rows } = await sql<{ nodo: string }>`
    with recursive ascendencia (linea_id, nodo, nivel) as (
      ${ascendenciaDeCopias(empresa, sql`select ${id}::uuid as id`)}
    )
    select nodo from ascendencia order by nivel`.execute(db);
  return rows.map((f) => lineaId(f.nodo));
}
