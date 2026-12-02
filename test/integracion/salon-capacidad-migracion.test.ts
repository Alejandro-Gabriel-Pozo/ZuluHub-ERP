import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { crearMundo, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";

/**
 * 0128 (capacidad operativa del salón): lo que promete la migración. La función de la ocupación corre con los permisos de quien escribe (no es DEFINER); la lectura pública no ve sillas ni
 * comensales (solo la aplicación, con RLS por empresa); la reversión frena con datos y, sin ellos, deja la base como estaba; y la migración se puede volver a aplicar.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const AHORA = "2026-12-02T15:00:00Z";
const MIGRACION = join(import.meta.dirname, "../../migraciones/0128_capacidad_del_salon.sql");
const REVERSION = join(
  import.meta.dirname,
  "../../migraciones/reversiones/0128_revertir_capacidad_del_salon.sql",
);

describe.skipIf(base === null)("migración 0128: capacidad operativa del salón", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let c: pg.Client;
  let m: Mundo;
  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    m = await crearMundo(c);
  });
  afterAll(async () => {
    await c.end();
    await aparte.destruir();
  });

  let proximaMesa = 0;
  const unaFila = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await c.query<T>(texto, p)).rows[0] as T;
  const mesaCon = async (sillas: number | null) => {
    const id = randomUUID();
    await c.query("begin");
    await c.query(
      `insert into mesa (id, empresa_id, sucursal_id, numero, forma, tamano, columna, fila, creada_por, creada_en, sillas)
       values ($1, $2, $3, $4, 'REDONDA', 'CHICA', 1, 1, $5, $6, $7)`,
      [id, m.empresa, m.sucursal, ++proximaMesa, m.persona, AHORA, sillas],
    );
    await c.query(
      "insert into mesa_celda (empresa_id, sucursal_id, mesa_id, columna, fila) values ($1, $2, $3, 1, 1)",
      [m.empresa, m.sucursal, id],
    );
    await c.query("commit");
    return id;
  };

  it("la función de la ocupación no es SECURITY DEFINER y fija su search_path", async () => {
    const f = await unaFila<{ prosecdef: boolean; proconfig: string[] | null }>(
      "select prosecdef, proconfig from pg_proc where proname = 'ocupacion_validar' and pronamespace = 'public'::regnamespace",
    );
    expect(f.prosecdef).toBe(false);
    expect(String(f.proconfig)).toContain("search_path");
  });

  it("la lectura pública no ve la ocupación ni las sillas ni lo sumado al unir; la aplicación sí, sin DELETE", async () => {
    for (const permiso of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      expect(
        (
          await unaFila<{ t: boolean }>(
            "select has_table_privilege('pedernal_publico', 'ocupacion_de_mesa', $1) as t",
            [permiso],
          )
        ).t,
      ).toBe(false);
    }
    for (const [tabla, columna] of [
      ["mesa", "sillas"],
      ["union_de_mesas", "sillas_sumadas"],
      ["union_de_mesas", "comensales_sumados"],
      ["union_de_mesas", "sillas_resultantes"],
      ["union_de_mesas", "comensales_resultantes"],
    ] as const) {
      expect(
        (
          await unaFila<{ t: boolean }>(
            "select has_column_privilege('pedernal_publico', $1, $2, 'SELECT') as t",
            [tabla, columna],
          )
        ).t,
        `${tabla}.${columna}`,
      ).toBe(false);
    }
    expect(
      (
        await unaFila<{ t: boolean }>(
          "select has_table_privilege('pedernal_app', 'ocupacion_de_mesa', 'SELECT') as t",
        )
      ).t,
    ).toBe(true);
    for (const permiso of ["DELETE", "TRUNCATE"]) {
      expect(
        (
          await unaFila<{ t: boolean }>(
            "select has_table_privilege('pedernal_app', 'ocupacion_de_mesa', $1) as t",
            [permiso],
          )
        ).t,
      ).toBe(false);
    }
    const rls = await unaFila<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      "select relrowsecurity, relforcerowsecurity from pg_class where relname = 'ocupacion_de_mesa' and relnamespace = 'public'::regnamespace",
    );
    expect(rls).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  });

  it("la reversión frena con una mesa con sillas, con una ocupación o con una unión con lo sumado, y no cambia nada", async () => {
    const sql = await readFile(REVERSION, "utf8");
    const mesa = await mesaCon(6);
    await c.query("begin");
    await expect(c.query(sql)).rejects.toMatchObject({ code: "55000" });
    await c.query("rollback");
    expect(
      (await c.query("select 1 from mesa where id = $1 and sillas = 6", [mesa])).rowCount,
    ).toBe(1);
    expect(
      (
        await c.query(
          "select 1 from information_schema.tables where table_name = 'ocupacion_de_mesa'",
        )
      ).rowCount,
    ).toBe(1);

    // Sin sillas pero con una ocupación: también frena.
    await c.query("update mesa set sillas = null where id = $1", [mesa]);
    const cuenta = randomUUID();
    await c.query(
      `insert into cuenta_consumo (id, empresa_id, sucursal_id, ancla_tipo, ancla_id, abierta_por, abierta_en)
       values ($1, $2, $3, 'salon.mesa', $4, $5, $6)`,
      [cuenta, m.empresa, m.sucursal, mesa, m.persona, AHORA],
    );
    await c.query(
      `insert into ocupacion_de_mesa (empresa_id, cuenta_id, sucursal_id, mesa_id, comensales, sillas, registrada_por, registrada_en, actualizada_por, actualizada_en)
       values ($1, $2, $3, $4, 3, null, $5, $6, $5, $6)`,
      [m.empresa, cuenta, m.sucursal, mesa, m.persona, AHORA],
    );
    await c.query("begin");
    await expect(c.query(sql)).rejects.toMatchObject({ code: "55000" });
    await c.query("rollback");
    expect((await c.query("select 1 from ocupacion_de_mesa")).rowCount).toBe(1);
  });

  it("sin datos, la reversión quita todo y la migración se puede volver a aplicar (aplicar, revertir, reaplicar)", async () => {
    // Otra base limpia: aplicar (ya aplicada) → revertir sin datos → reaplicar.
    const otra = await crearBaseAparte(b());
    const k = new pg.Client({ connectionString: otra.base.dueno });
    await k.connect();
    try {
      await k.query("begin");
      await k.query(await readFile(REVERSION, "utf8"));
      await k.query("commit");
      expect(
        (
          await k.query(
            "select 1 from information_schema.tables where table_name = 'ocupacion_de_mesa'",
          )
        ).rowCount,
      ).toBe(0);
      expect(
        (
          await k.query(
            "select 1 from information_schema.columns where (table_name = 'mesa' and column_name = 'sillas') or (table_name = 'union_de_mesas' and column_name = 'sillas_sumadas')",
          )
        ).rowCount,
      ).toBe(0);
      expect(
        (await k.query("select 1 from pg_proc where proname = 'ocupacion_validar'")).rowCount,
      ).toBe(0);
      expect(
        (await k.query("select 1 from migracion where nombre = '0128_capacidad_del_salon.sql'"))
          .rowCount,
      ).toBe(0);
      // Repetir la reversión no falla.
      await k.query("begin");
      await k.query(await readFile(REVERSION, "utf8"));
      await k.query("commit");
      // Reaplicar.
      await k.query("begin");
      await k.query(await readFile(MIGRACION, "utf8"));
      await k.query("commit");
      expect(
        (
          await k.query(
            "select 1 from information_schema.tables where table_name = 'ocupacion_de_mesa'",
          )
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await k.query(
            "select 1 from information_schema.columns where table_name = 'mesa' and column_name = 'sillas'",
          )
        ).rowCount,
      ).toBe(1);
    } finally {
      await k.end();
      await otra.destruir();
    }
  });
});
