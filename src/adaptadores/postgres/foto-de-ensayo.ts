/**
 * Lo que el ensayo de migraciones (`scripts/ensayo-de-migraciones.ts`) le pregunta a la base DESCARTABLE: la foto del antes y el después, y los chequeos posteriores en solo lectura.
 * Lo carga Node directo desde el script (borra los tipos al cargar).
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";

export type Foto = Readonly<{
  filas: ReadonlyMap<string, string>;
  huellas: ReadonlyMap<string, string>;
  registradas: ReadonlyMap<string, number>;
  sinValidar: readonly string[];
  roles: ReadonlyMap<string, string>;
  bytes: string;
}>;

export async function sacarFoto(url: string): Promise<Foto> {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    const tablas = await cliente.query<{ esquema: string; tabla: string }>(
      `SELECT n.nspname AS esquema, c.relname AS tabla FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND n.nspname NOT LIKE 'pg\\_%' ORDER BY 1, 2`,
    );
    const filas = new Map<string, string>();
    const huellas = new Map<string, string>();
    for (const { esquema, tabla } of tablas.rows) {
      // La base arma el nombre (`%I`) a partir de parámetros: nada se pega dentro del texto de la consulta.
      const r = await cliente.query<{ filas: string; huella: string }>(
        `SELECT (xpath('/row/filas/text()', x))[1]::text AS filas, (xpath('/row/huella/text()', x))[1]::text AS huella
           FROM query_to_xml(format('SELECT count(*) AS filas, COALESCE(sum(hashtextextended(t::text, 0)), 0) AS huella FROM %I.%I t', $1::text, $2::text), false, true, '') AS x`,
        [esquema, tabla],
      );
      filas.set(`${esquema}.${tabla}`, r.rows[0]?.filas ?? "0");
      huellas.set(`${esquema}.${tabla}`, r.rows[0]?.huella ?? "0");
    }
    const hayRegistro = await cliente.query<{ hay: boolean }>(
      "SELECT to_regclass('public.migracion') IS NOT NULL AS hay",
    );
    const registradas = new Map<string, number>();
    if (hayRegistro.rows[0]?.hay === true) {
      const r = await cliente.query<{ nombre: string; desde: string }>(
        "SELECT nombre, (extract(epoch FROM aplicada_en) * 1000)::text AS desde FROM public.migracion",
      );
      for (const fila of r.rows) registradas.set(fila.nombre, Number(fila.desde));
    }
    const sinValidar = await cliente.query<{ que: string }>(
      `SELECT 'restricción ' || conrelid::regclass || '.' || conname AS que FROM pg_constraint WHERE NOT convalidated
       UNION ALL SELECT 'índice ' || indexrelid::regclass FROM pg_index WHERE NOT indisvalid
       UNION ALL SELECT 'disparador apagado ' || tgrelid::regclass || '.' || tgname FROM pg_trigger WHERE tgenabled = 'D'
       ORDER BY 1`,
    );
    const roles = await cliente.query<{ rol: string; permisos: string }>(
      `SELECT r.rolname AS rol, (SELECT count(*) FROM information_schema.role_table_grants g WHERE g.grantee = r.rolname)::text AS permisos
         FROM pg_roles r WHERE r.rolname LIKE 'pedernal\\_%' ORDER BY 1`,
    );
    const bytes = await cliente.query<{ bytes: string }>(
      "SELECT pg_database_size(current_database())::text AS bytes",
    );
    return {
      filas,
      huellas,
      registradas,
      sinValidar: sinValidar.rows.map((f) => f.que),
      roles: new Map(roles.rows.map((f) => [f.rol, f.permisos])),
      bytes: bytes.rows[0]?.bytes ?? "0",
    };
  } finally {
    await cliente.end();
  }
}

export async function esSuperusuario(url: string): Promise<boolean> {
  const fila = await unaFila<{ superusuario: boolean }>(
    url,
    "SELECT rolsuper AS superusuario FROM pg_roles WHERE rolname = current_user",
  );
  return fila.superusuario;
}

/** El reloj de la base, en milisegundos: el mismo con el que se marcan las migraciones aplicadas. */
export async function ahoraDeLaBase(url: string): Promise<number> {
  const fila = await unaFila<{ ahora: string }>(
    url,
    "SELECT (extract(epoch FROM clock_timestamp()) * 1000)::text AS ahora",
  );
  return Number(fila.ahora);
}

async function unaFila<T extends pg.QueryResultRow>(url: string, sql: string): Promise<T> {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    const r = await cliente.query<T>(sql);
    return r.rows[0] as T;
  } finally {
    await cliente.end();
  }
}

/** Cada chequeo corre en una transacción de SOLO LECTURA y tiene que devolver una fila, una columna, un entero. */
export async function correrChequeos(url: string, carpeta: string) {
  const archivos = (await readdir(carpeta)).filter((n) => n.endsWith(".sql")).sort();
  const resultados: { chequeo: string; valor: string | null; error: string | null }[] = [];
  for (const archivo of archivos) {
    const sql = await readFile(join(carpeta, archivo), "utf8");
    const cliente = new pg.Client({ connectionString: url });
    await cliente.connect();
    try {
      await cliente.query("BEGIN TRANSACTION READ ONLY");
      // Protocolo extendido (`queryMode`, que los tipos de `pg` no declaran): una sola sentencia por consulta, así un `COMMIT;` colado falla.
      const consulta = {
        text: sql,
        rowMode: "array",
        queryMode: "extended",
      } as pg.QueryArrayConfig;
      const r = await cliente.query<unknown[]>(consulta);
      const celda = r.rows[0]?.[0];
      const valor = typeof celda === "string" || typeof celda === "number" ? String(celda) : "";
      const bien = r.rows.length === 1 && r.fields.length === 1 && /^-?\d+$/.test(valor);
      resultados.push({
        chequeo: archivo,
        valor: bien ? valor : null,
        error: bien ? null : "no devolvió un único número",
      });
    } catch (falla) {
      resultados.push({
        chequeo: archivo,
        valor: null,
        error: falla instanceof Error ? falla.message : "falla",
      });
    } finally {
      await cliente.end();
    }
  }
  return resultados;
}
