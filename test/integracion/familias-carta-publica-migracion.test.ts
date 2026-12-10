import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * 0160 (FAM-2a) contra una base real con base PROPIA: solo da al rol público el SELECT de `miembro_de_familia.nombre_en_familia`. Ni la clave de comparación ni ninguna otra columna, ni escritura. La reversión
 * quita ese permiso sin tocar datos, se repite sin efecto y se vuelve a aplicar; aplicarla dos veces seguidas se frena con un error claro. Previene: que el rol público lea de más o que la reversión se lleve datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const NOMBRE = "0160_nombre_en_la_familia_para_la_carta.sql";
const REVERSION = "reversiones/0160_revertir_nombre_en_la_familia_para_la_carta.sql";

describe.skipIf(base === null)(
  "migración 0160: la carta pública lee el nombre dentro de la familia",
  () => {
    const abiertas: { c: pg.Client; destruir: () => Promise<void> }[] = [];
    afterAll(async () => {
      for (const a of abiertas) {
        await a.c.end();
        await a.destruir();
      }
    });
    async function abrir() {
      const propia = await crearBaseAparte(base as BaseDePruebas);
      const c = new pg.Client({ connectionString: propia.base.dueno });
      await c.connect();
      abiertas.push({ c, destruir: propia.destruir });
      return c;
    }
    const columnasDelPublico = async (c: pg.Client) =>
      (
        await c.query<{ c: string }>(
          `select column_name as c from information_schema.column_privileges
          where grantee = 'pedernal_publico' and table_name = 'miembro_de_familia' and privilege_type = 'SELECT' order by 1`,
        )
      ).rows.map((r) => r.c);

    it("el rol público lee solo las columnas de la carta más `nombre_en_familia` (nunca la clave) y no escribe", async () => {
      const c = await abrir();
      expect(await columnasDelPublico(c)).toEqual([
        "empresa_id",
        "familia_id",
        "nombre_en_familia",
        "posicion",
        "producto_id",
        "quitado_en",
      ]);
      const { rows } = await c.query<{ p: string }>(
        `select p from unnest(array['INSERT','UPDATE','DELETE','TRUNCATE']) p where has_table_privilege('pedernal_publico', 'miembro_de_familia', p)`,
      );
      expect(rows).toEqual([]);
      const escribe = await c.query<{ e: boolean }>(
        "select has_column_privilege('pedernal_publico', 'public.miembro_de_familia', 'nombre_en_familia', 'UPDATE') as e",
      );
      expect(escribe.rows[0]?.e).toBe(false);
    });

    it("la reversión quita el permiso sin tocar datos, se repite sin efecto, se vuelve a aplicar y aplicarla dos veces seguidas se frena", async () => {
      const c = await abrir();
      const sql = {
        migracion: await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8"),
        reversion: await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"),
      };
      await c.query("BEGIN");
      try {
        await c.query(sql.reversion);
        expect(await columnasDelPublico(c)).toEqual([
          "empresa_id",
          "familia_id",
          "posicion",
          "producto_id",
          "quitado_en",
        ]);
        expect(
          (await c.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
        ).toBe(0);
        await c.query(sql.reversion);
        await c.query(sql.migracion);
        expect(await columnasDelPublico(c)).toContain("nombre_en_familia");
        await expect(c.query(sql.migracion)).rejects.toThrow(/ya está aplicada/);
      } finally {
        await c.query("ROLLBACK");
      }
    });
  },
);
