/**
 * Conteos sobre la copia restaurada en el Postgres DESCARTABLE del ensayo (`scripts/contar-en-copia.ts`, DEC-CI-016). El registro del CI es PÚBLICO: de la base salen SOLO una cantidad, un total y una moneda,
 * cada uno con forma cerrada; de un error sale solo el código SQL. La escritura la impide la base, no una lista de palabras: transacción `READ ONLY`, una sola sentencia (protocolo extendido) y un rol
 * creado para esto que solo puede leer (sin superusuario: no alcanza archivos ni programas del servidor). Lo carga Node directo desde el script.
 */
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";

export type ResultadoDelConteo = Readonly<{ ok: boolean; lineas: readonly string[] }>;

const NOMBRE_DE_ARCHIVO = /^[a-z0-9-]{1,80}\.sql$/;
const COLUMNAS = "cantidad,total,moneda";
const CANTIDAD = /^\d{1,9}$/;
const TOTAL = /^-?\d{1,15}(\.\d{1,2})?$/;
const MONEDAS = new Set(["ARS", "USD"]);
const CODIGO_SQL = /^[0-9A-Z]{5}$/;

/** Sin las líneas de comentario, el archivo tiene que ser una consulta. */
const esUnaConsulta = (sql: string): boolean =>
  /^(select|with)\b/i.test(
    sql
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim(),
  );

/** Las líneas públicas de un resultado, o `null` si algo no tiene la forma permitida (entonces no se muestra NADA de él). */
function lineasDe(campos: readonly string[], filas: readonly unknown[][]): string[] | null {
  if (campos.join(",") !== COLUMNAS || filas.length > MONEDAS.size) return null;
  const vistas = new Set<string>();
  const lineas: string[] = [];
  for (const fila of filas) {
    const [cantidad, total, moneda] = fila.map((v) =>
      typeof v === "string" || typeof v === "number" ? String(v) : "",
    ) as [string, string, string];
    if (!CANTIDAD.test(cantidad) || !TOTAL.test(total) || !MONEDAS.has(moneda)) return null;
    if (vistas.has(moneda)) return null;
    vistas.add(moneda);
    lineas.push(`cantidad ${cantidad}, total ${total} ${moneda}`);
  }
  return lineas.length === 0 ? ["cantidad 0"] : lineas;
}

async function conCliente<T>(url: string, hacer: (c: pg.Client) => Promise<T>): Promise<T> {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    return await hacer(cliente);
  } finally {
    await cliente.end();
  }
}

export async function contarEnLaCopia(
  urlDelSuperusuario: string,
  carpeta: string,
): Promise<ResultadoDelConteo> {
  const archivos = (await readdir(carpeta)).filter((n) => n.endsWith(".sql")).sort();
  if (archivos.length === 0) return { ok: true, lineas: ["Conteos: ninguno definido."] };

  const rol = `conteo_${randomBytes(6).toString("hex")}`;
  const clave = randomBytes(24).toString("hex");
  const url = new URL(urlDelSuperusuario);
  const base = decodeURIComponent(url.pathname.slice(1)).replaceAll('"', '""');
  url.username = rol;
  url.password = clave;

  await conCliente(urlDelSuperusuario, async (c) => {
    await c.query(`CREATE ROLE ${rol} LOGIN BYPASSRLS PASSWORD '${clave}'`);
    await c.query(`GRANT pg_read_all_data TO ${rol}`);
    await c.query(`GRANT CONNECT ON DATABASE "${base}" TO ${rol}`);
  });

  let ok = true;
  const lineas: string[] = [];
  try {
    for (const [i, archivo] of archivos.entries()) {
      const titulo = `conteo ${i + 1}${NOMBRE_DE_ARCHIVO.test(archivo) ? ` (${archivo.slice(0, -4)})` : ""}`;
      const sql = await readFile(join(carpeta, archivo), "utf8");
      if (!NOMBRE_DE_ARCHIVO.test(archivo) || !esUnaConsulta(sql)) {
        ok = false;
        lineas.push(`${titulo}: FALLA (el archivo no es una consulta permitida)`);
        continue;
      }
      try {
        const salida = await conCliente(url.toString(), async (c) => {
          await c.query("BEGIN TRANSACTION READ ONLY");
          // `queryMode` (que los tipos de `pg` no declaran): protocolo extendido, una sola sentencia por consulta.
          const r = await c.query<unknown[]>({
            text: sql,
            rowMode: "array",
            queryMode: "extended",
          } as pg.QueryArrayConfig);
          return lineasDe(
            r.fields.map((f) => f.name),
            r.rows,
          );
        });
        if (salida === null) {
          ok = false;
          lineas.push(`${titulo}: FALLA (el resultado no tiene la forma permitida)`);
        } else lineas.push(...salida.map((l) => `${titulo}: ${l}`));
      } catch (falla) {
        ok = false;
        const codigo = (falla as { code?: unknown }).code;
        lineas.push(
          `${titulo}: FALLA (${typeof codigo === "string" && CODIGO_SQL.test(codigo) ? `SQL ${codigo}` : "error desconocido"})`,
        );
      }
    }
  } finally {
    await conCliente(urlDelSuperusuario, async (c) => {
      await c.query(`REVOKE CONNECT ON DATABASE "${base}" FROM ${rol}`);
      await c.query(`DROP ROLE ${rol}`);
    });
  }
  return { ok, lineas };
}
