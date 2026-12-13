import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0177 (Reservas): los tres índices que reconocen a un huésped que ya se alojó. Contra Postgres real: la expresión del teléfono se acepta como inmutable, los índices existen, la búsqueda los
 * USA (sin ellos recorrería toda `estadia` de todas las empresas) y la reversión los quita sin tocar datos y se puede repetir. Previene: una expresión no inmutable que rompa la migración en producción,
 * un índice que no coincide con la consulta de la aplicación y una reversión que falla a la segunda vez.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const INDICES = ["estadia_por_documento_idx", "estadia_por_email_idx", "estadia_por_telefono_idx"];

describe.skipIf(base === null)("migración 0177: índices de huésped recurrente", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const existentes = async (): Promise<string[]> => {
    const r = await dueno.query<{ indexname: string }>(
      "select indexname from pg_indexes where tablename = 'estadia' and indexname = any($1) order by indexname",
      [INDICES],
    );
    return r.rows.map((f) => f.indexname);
  };

  it("los tres índices existen, son parciales y empiezan por la empresa", async () => {
    expect(await existentes()).toEqual(INDICES);
    const r = await dueno.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where tablename = 'estadia' and indexname = any($1)",
      [INDICES],
    );
    for (const { indexdef } of r.rows) {
      expect(indexdef).toContain("(empresa_id, ");
      expect(indexdef).toContain(" WHERE ");
    }
  });

  it("las búsquedas por documento, correo y teléfono (últimos 10 dígitos) usan su índice", async () => {
    const plan = async (sql: string): Promise<string> => {
      await dueno.query("begin");
      try {
        await dueno.query("set local enable_seqscan = off");
        const r = await dueno.query<Record<string, string>>(`explain ${sql}`);
        return r.rows.map((f) => Object.values(f)[0]).join("\n");
      } finally {
        await dueno.query("rollback");
      }
    };
    const empresa = "00000000-0000-0000-0000-000000000001";
    expect(
      await plan(
        `select 1 from estadia where empresa_id = '${empresa}' and documento_tipo = 'DNI' and documento_numero = '30123456'`,
      ),
    ).toContain("estadia_por_documento_idx");
    expect(
      await plan(`select 1 from estadia where empresa_id = '${empresa}' and email = 'a@b.com'`),
    ).toContain("estadia_por_email_idx");
    expect(
      await plan(
        `select 1 from estadia where empresa_id = '${empresa}' and telefono is not null and right(regexp_replace(telefono, '\\D', '', 'g'), 10) = '2994123456'`,
      ),
    ).toContain("estadia_por_telefono_idx");
  });

  it("la reversión quita los tres índices, se puede repetir y la migración se puede volver a aplicar", async () => {
    const reversion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0177_revertir_estadia_para_huesped_recurrente.sql"),
      "utf8",
    );
    const migracion = await readFile(
      join(CARPETA_DE_MIGRACIONES, "0177_estadia_para_huesped_recurrente.sql"),
      "utf8",
    );
    await dueno.query(reversion);
    expect(await existentes()).toEqual([]);
    await dueno.query(reversion);
    expect(await existentes()).toEqual([]);
    await dueno.query(migracion);
    expect(await existentes()).toEqual(INDICES);
  });
});
