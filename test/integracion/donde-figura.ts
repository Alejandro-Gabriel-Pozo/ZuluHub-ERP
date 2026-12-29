import type pg from "pg";

/**
 * En qué columnas de la base aparece esta persona, y cuántas filas en cada una. Mira TODAS las columnas `uuid` del esquema: previene que una tabla nueva deje una carga por script a nombre
 * del gerente sin que ninguna prueba la nombre.
 */
export async function dondeFigura(
  dueno: pg.Client,
  personaId: string,
): Promise<Record<string, number>> {
  const columnas = await dueno.query<{ consulta: string; donde: string }>(
    `select format('select count(*)::int as n from %I where %I = $1', c.table_name, c.column_name) as consulta, c.table_name || '.' || c.column_name as donde
       from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type = 'uuid'
      order by donde`,
  );
  const figura: Record<string, number> = {};
  for (const { consulta, donde } of columnas.rows) {
    const n = (await dueno.query<{ n: number }>(consulta, [personaId])).rows[0]?.n ?? 0;
    if (n > 0) figura[donde] = n;
  }
  return figura;
}
