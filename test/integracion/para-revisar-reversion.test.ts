import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { esperarBloqueo } from "./sesiones";

/**
 * La reversión de 0274: frena si hay marcas (también si entran mientras corre), sin marcas saca índice, tabla, función y su fila del registro, se
 * puede repetir y la migración se puede volver a aplicar. Previene: una reversión que borre quién revisó qué, o que deje la base a medias.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0274_revision_de_excepciones.sql";
const REVERSION = "reversiones/0274_revertir_revision_de_excepciones.sql";

const foto = async (c: pg.Client): Promise<string> => {
  const consultas = [
    "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' order by 1, 2",
    "select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1",
    "select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2",
    "select tgrelid::regclass::text as t, tgname from pg_trigger where not tgisinternal order by 1, 2",
    "select proname from pg_proc where pronamespace = 'public'::regnamespace order by 1",
    "select table_name, column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee <> 'postgres' order by 1, 2, 3, 4",
  ];
  const r: unknown[] = [];
  for (const q of consultas) r.push((await c.query(q)).rows);
  return JSON.stringify(r);
};

const codigoDe = (c: pg.Client, sql: string) =>
  c.query(sql).then(
    () => null,
    (e: unknown) => (e as { code?: string }).code ?? "sin código",
  );

describe.skipIf(base === null)("migración 0274: reversión", () => {
  const montar = async () => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
    return { aparte, c, reversion, migracion };
  };

  it("con una marca cargada FRENA (55000) y no cambia nada", async () => {
    const { aparte, c, reversion } = await montar();
    try {
      // La fila se siembra sin disparadores ni claves foráneas: acá solo importa que haya una.
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query(
        `insert into revision_de_excepcion (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella)
         values ($1, 1, 1, true, $2, $3, $4)`,
        [randomUUID(), randomUUID(), "clave-de-prueba-0274", "a".repeat(64)],
      );
      await c.query("commit");
      const antes = await foto(c);
      expect(await codigoDe(c, reversion)).toBe("55000");
      await c.query("rollback");
      expect(await foto(c)).toBe(antes);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });

  it("sin marcas revierte, se puede repetir sin cambiar nada y la migración se vuelve a aplicar igual", async () => {
    const { aparte, c, reversion, migracion } = await montar();
    try {
      const con = await foto(c);
      await c.query(reversion);
      const rastro = await c.query(
        `select 1 from pg_class where relname in ('revision_de_excepcion', 'auditoria_empresa_para_revisar_ix')
         union all select 1 from pg_proc where proname = 'revision_de_excepcion_validar_alta'
         union all select 1 from public.migracion where nombre = '${MIGRACION}'`,
      );
      expect(rastro.rowCount).toBe(0);
      // Repetirla no falla ni cambia nada.
      const sin = await foto(c);
      await c.query(reversion);
      expect(await foto(c)).toBe(sin);
      await c.query(migracion);
      expect(await foto(c)).toBe(con);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });

  it("una marca que entra mientras corre la reversión no se pierde: la reversión espera y frena", async () => {
    const { aparte, c, reversion } = await montar();
    const otra = new pg.Client({ connectionString: aparte.base.dueno });
    await otra.connect();
    try {
      // La marca queda escrita sin confirmar: la reversión tiene que esperarla antes de mirar.
      await otra.query("begin");
      await otra.query("set local session_replication_role = replica");
      await otra.query(
        `insert into revision_de_excepcion (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella)
         values ($1, 1, 1, true, $2, $3, $4)`,
        [randomUUID(), randomUUID(), "clave-de-prueba-0274", "a".repeat(64)],
      );
      const pid = Number(
        (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]?.pid,
      );
      const revirtiendo = codigoDe(c, reversion);
      expect(await esperarBloqueo(otra, pid)).toBe(true);
      await otra.query("commit");
      expect(await revirtiendo).toBe("55000");
      expect((await otra.query("select 1 from revision_de_excepcion")).rowCount).toBe(1);
    } finally {
      await otra.end();
      await c.end();
      await aparte.destruir();
    }
  });
});
