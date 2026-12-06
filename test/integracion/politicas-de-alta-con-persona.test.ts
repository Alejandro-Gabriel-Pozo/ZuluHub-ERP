import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import type { BaseDePruebas } from "./global";

/**
 * COM-17 (AUD-AISL-2): toda política de alta (INSERT) PERMISIVA sobre una tabla con la columna `registrado_por` ata esa columna a QUIEN actúa: `app_persona_id()` (la persona del
 * contexto firmado) o `app_actor_plataforma()` (el actor firmado de la plataforma). Con dos políticas permisivas de INSERT vale la más floja (se suman con OR), así que se miran
 * TODAS. Las restrictivas solo restan y no cuentan. Una política nueva sin esa condición rompe esta prueba: un error de código no puede guardar un movimiento «a nombre de otro».
 *
 * Lee el esquema REAL (`pg_policies` de la base migrada), no el texto de las migraciones: lo que vale es lo que la base aplica. Lista de excepciones con motivo, que solo se achica:
 * hoy está vacía. La violación inyectada (una tabla con una política floja, en una base aparte) prueba que el detector detecta.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

/** Tablas con `registrado_por` cuya política de alta no ata a la persona, con el motivo. Solo se achica; entrar acá lo decide el dueño. */
const EXCEPCIONES: Readonly<Record<string, string>> = {};

/** Las condiciones que atan la fila a quien actúa. */
const ATADURAS = ["app_persona_id", "app_actor_plataforma"] as const;

type Floja = Readonly<{ tabla: string; politica: string }>;

/** Las políticas permisivas de INSERT sobre tablas con `registrado_por` que no nombran ninguna de las ataduras. */
async function politicasFlojas(c: pg.Client): Promise<Floja[]> {
  const { rows } = await c.query<{ tabla: string; politica: string; with_check: string | null }>(
    `select p.tablename as tabla, p.policyname as politica, p.with_check
       from pg_policies p
      where p.schemaname = 'public' and p.cmd = 'INSERT' and p.permissive = 'PERMISSIVE'
        and exists (
          select 1 from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = p.tablename and c.column_name = 'registrado_por'
        )
      order by 1, 2`,
  );
  return rows
    .filter((r) => !ATADURAS.some((a) => (r.with_check ?? "").includes(a)))
    .map((r) => ({ tabla: r.tabla, politica: r.politica }));
}

describe.skipIf(base === null)("COM-17: el alta registra a quien actúa", () => {
  const b = () => base as BaseDePruebas;

  it("toda política de alta sobre una tabla con `registrado_por` lo ata a la persona o al actor (salvo la lista, hoy vacía)", async () => {
    const c = new pg.Client({ connectionString: b().dueno });
    await c.connect();
    try {
      const flojas = (await politicasFlojas(c)).filter((f) => !(f.tabla in EXCEPCIONES));
      expect(flojas).toEqual([]);
      const tablasConPolitica = await c.query(
        `select 1 from pg_policies p where p.schemaname = 'public' and p.cmd = 'INSERT' and p.with_check like '%registrado_por%'`,
      );
      // Control de la propia prueba: el detector ve políticas de verdad (no pasa por mirar un esquema vacío).
      expect(tablasConPolitica.rowCount).toBeGreaterThan(15);
    } finally {
      await c.end();
    }
  });

  it("cada excepción sigue siendo necesaria (una que ya cumple se saca de la lista)", async () => {
    const c = new pg.Client({ connectionString: b().dueno });
    await c.connect();
    try {
      const flojas = new Set((await politicasFlojas(c)).map((f) => f.tabla));
      for (const tabla of Object.keys(EXCEPCIONES)) {
        expect(flojas.has(tabla), `${tabla} ya ata a la persona: sacala de EXCEPCIONES`).toBe(true);
      }
    } finally {
      await c.end();
    }
  });

  it("violación inyectada: una tabla con `registrado_por` y una política de alta que solo mira la empresa se detecta; atada a la persona, no", async () => {
    const aparte = await crearBaseAparte(b());
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      await c.query(
        `create table prueba_de_alta (id uuid primary key default gen_random_uuid(), empresa_id uuid not null, registrado_por uuid not null)`,
      );
      await c.query(
        `create policy prueba_de_alta_floja on prueba_de_alta for insert to pedernal_app with check (empresa_id = (select app_empresa_id()))`,
      );
      expect((await politicasFlojas(c)).filter((f) => f.tabla === "prueba_de_alta")).toEqual([
        { tabla: "prueba_de_alta", politica: "prueba_de_alta_floja" },
      ]);
      await c.query(
        `alter policy prueba_de_alta_floja on prueba_de_alta with check (empresa_id = (select app_empresa_id()) and registrado_por is not distinct from (select app_persona_id()))`,
      );
      expect((await politicasFlojas(c)).filter((f) => f.tabla === "prueba_de_alta")).toEqual([]);
      // Con una segunda permisiva floja al lado vale la más floja (se suman con OR): se detecta la segunda.
      await c.query(
        `create policy prueba_de_alta_floja_2 on prueba_de_alta for insert to pedernal_app with check (empresa_id = (select app_empresa_id()))`,
      );
      expect((await politicasFlojas(c)).filter((f) => f.tabla === "prueba_de_alta")).toEqual([
        { tabla: "prueba_de_alta", politica: "prueba_de_alta_floja_2" },
      ]);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});
