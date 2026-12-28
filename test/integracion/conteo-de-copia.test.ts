import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { contarEnLaCopia } from "../../src/adaptadores/postgres/conteo-de-copia";

/**
 * El conteo sobre la copia restaurada muestra resultados en un registro PÚBLICO (DEC-CI-016). Contra una base real: sale solo cantidad, total y moneda; nada de la base se escapa por una columna, un valor
 * o el texto de un error; y la base rechaza escribir.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("conteos sobre la copia restaurada", () => {
  const carpeta = mkdtempSync(join(tmpdir(), "conteos-"));
  const url = base?.admin ?? "";
  const tabla = `public.conteo_prueba_${Date.now()}`;

  const consultar = async (sql: string) => {
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    try {
      return (await c.query(sql)).rows as Record<string, unknown>[];
    } finally {
      await c.end();
    }
  };
  const correr = async (sql: string) => {
    writeFileSync(join(carpeta, "uno.sql"), sql);
    return contarEnLaCopia(url, carpeta);
  };

  beforeAll(async () => {
    if (base === null) return;
    await consultar(`create table ${tabla} (nombre text, importe numeric(18,2))`);
    await consultar(
      `insert into ${tabla} values ('Persona Secreta', 100.50), ('Otra Persona', 20)`,
    );
  });
  afterAll(async () => {
    rmSync(carpeta, { recursive: true, force: true });
    if (base === null) return;
    await consultar(`drop table ${tabla}`);
  });

  it("muestra cantidad, total y moneda, también con un comentario y sin filas", async () => {
    expect(
      await correr(
        `-- comentario\nselect count(*) as cantidad, sum(importe) as total, 'ARS' as moneda from ${tabla};`,
      ),
    ).toEqual({ ok: true, lineas: ["conteo 1 (uno): cantidad 2, total 120.50 ARS"] });
    expect(
      await correr(`select 1 as cantidad, 1 as total, 'ARS' as moneda from ${tabla} where false`),
    ).toEqual({ ok: true, lineas: ["conteo 1 (uno): cantidad 0"] });
  });

  it.each([
    [
      "una columna de más",
      `select 1 as cantidad, 1 as total, 'ARS' as moneda, nombre from ${tabla}`,
    ],
    [
      "un nombre como cantidad",
      `select nombre as cantidad, 1 as total, 'ARS' as moneda from ${tabla}`,
    ],
    ["un nombre como moneda", `select 1 as cantidad, 1 as total, nombre as moneda from ${tabla}`],
    ["filas sueltas", `select 1 as cantidad, importe as total, 'ARS' as moneda from ${tabla}`],
    ["un error que cita un dato", `select nombre::int as cantidad from ${tabla}`],
    ["leer un archivo del servidor", "select length(pg_read_file('PG_VERSION')) as cantidad"],
  ])("corta sin mostrar datos: %s", async (_, sql) => {
    const r = await correr(sql);
    expect(r.ok).toBe(false);
    expect(r.lineas).toHaveLength(1);
    expect(r.lineas[0]).toMatch(
      /^conteo 1 \(uno\): FALLA \((el resultado no tiene la forma permitida|SQL [0-9A-Z]{5})\)$/,
    );
  });

  it.each([
    ["un DELETE", `delete from ${tabla}`],
    ["un DELETE escondido en un WITH", `with x as (delete from ${tabla} returning 1) select 1`],
    ["dos sentencias", `select 1; delete from ${tabla}`],
    ["salir de la transacción", `select 1; commit; delete from ${tabla}`],
  ])("la base no deja escribir: %s", async (_, sql) => {
    expect((await correr(sql)).ok).toBe(false);
    expect(await consultar(`select count(*)::int as n from ${tabla}`)).toEqual([{ n: 2 }]);
  });

  it("el rol que creó para leer no queda", async () => {
    await correr("select 1 as cantidad, 1 as total, 'ARS' as moneda");
    expect(
      await consultar(
        "select count(*)::int as n from pg_roles where rolname ~ '^conteo_[0-9a-f]{12}$'",
      ),
    ).toEqual([{ n: 0 }]);
  });
});
