import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { grupoDeBase, productoDeBase } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import { SesionDePrueba } from "./sesiones";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * 0127 (la marca «aparece en la guía» del grupo) contra una base real: nace en false, un grupo de tamaño (VARIANTE) nunca se marca (el CHECK, por el dueño y por la app, al
 * crear y al cambiar), la app solo cambia esa columna del grupo con lo que ya tenía otorgado, el rol público la lee junto a las demás del grupo, y la reversión (frena con
 * grupos marcados, no usa CASCADE, se puede repetir y volver a aplicar).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const CARPETA = join(import.meta.dirname, "../../migraciones/reversiones");
const REVERSION = "0127_revertir_grupo_en_la_guia_de_la_carta.sql";

describe.skipIf(base === null)("migración 0127: grupo en la guía de la carta", () => {
  // Base PROPIA: la reversión hace DDL con AccessExclusive y en la base compartida se cruzaría con otros archivos que corren a la vez.
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let empresa: string;
  let producto: string;

  const comoApp = (e: string) =>
    SesionDePrueba.abrir(propia.base, "pedernal_app", comoEmpresa(e as never));
  const intentar = async (e: string, sql: string, p: unknown[] = []): Promise<string | null> => {
    const s = await comoApp(e);
    try {
      const r = await s.intentar(sql, p);
      if (r.ok) {
        await s.confirmar();
        return null;
      }
      return `${r.codigo}:${r.restriccion ?? ""}`;
    } finally {
      await s.cerrar();
    }
  };
  const marca = async (grupo: string) =>
    (
      await dueno.query<{ m: boolean }>(
        "select aparece_en_la_guia as m from grupo_de_elecciones where id = $1",
        [grupo],
      )
    ).rows[0]?.m;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as BaseDePruebas);
    entorno = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    empresa = (await crearEmpresaActiva(entorno)).empresa;
    producto = await productoDeBase(dueno, empresa);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  describe("la columna", () => {
    it("nace en false (todo nace cerrado), NOT NULL, y un grupo existente sigue igual", async () => {
      const g = await grupoDeBase(dueno, empresa, producto, { clase: "INCLUIDA", nombre: "Salsa" });
      expect(await marca(g)).toBe(false);
      const col = await dueno.query<{ is_nullable: string; column_default: string }>(
        `select is_nullable, column_default from information_schema.columns
          where table_name = 'grupo_de_elecciones' and column_name = 'aparece_en_la_guia'`,
      );
      expect(col.rows[0]).toEqual({ is_nullable: "NO", column_default: "false" });
    });

    it("un grupo de tamaño (VARIANTE) nunca se marca: el CHECK lo impide al crear y al cambiar, aun para el dueño", async () => {
      const p = await productoDeBase(dueno, empresa);
      const variante = await grupoDeBase(dueno, empresa, p, {
        clase: "VARIANTE",
        nombre: "Tamaño",
      });
      await expect(
        dueno.query("update grupo_de_elecciones set aparece_en_la_guia = true where id = $1", [
          variante,
        ]),
      ).rejects.toMatchObject({ code: "23514", constraint: "grupo_de_elecciones_guia_ck" });
      expect(await marca(variante)).toBe(false);
      const p2 = await productoDeBase(dueno, empresa);
      await expect(
        dueno.query(
          `insert into grupo_de_elecciones (empresa_id, producto_id, clase, es_tamano, nombre, nombre_clave, es_obligatorio, admite_varias, se_muestra_en_vidriera, orden, aparece_en_la_guia)
           values ($1, $2, 'VARIANTE', true, 'Tamaño', 'tamaño', true, false, true, 0, true)`,
          [empresa, p2],
        ),
      ).rejects.toMatchObject({ code: "23514", constraint: "grupo_de_elecciones_guia_ck" });
      // Y la clase no cambia después de crear el grupo: no se esquiva el CHECK pasándolo a otra clase y marcándolo.
      const incluida = await grupoDeBase(dueno, empresa, p, { clase: "INCLUIDA", nombre: "Pan" });
      await expect(
        dueno.query(
          "update grupo_de_elecciones set clase = 'VARIANTE', aparece_en_la_guia = true where id = $1",
          [incluida],
        ),
      ).rejects.toMatchObject({ code: "23514" });
    });

    it("la app marca un grupo incluido o adicional y lo desmarca; la versión del grupo sube sola", async () => {
      const g = await grupoDeBase(dueno, empresa, producto, {
        clase: "ADICIONAL",
        nombre: "Extras",
      });
      const version = async () =>
        Number(
          (
            await dueno.query<{ v: string }>(
              "select version as v from grupo_de_elecciones where id = $1",
              [g],
            )
          ).rows[0]?.v,
        );
      const antes = await version();
      expect(
        await intentar(
          empresa,
          "update grupo_de_elecciones set aparece_en_la_guia = true where id = $1",
          [g],
        ),
      ).toBeNull();
      expect(await marca(g)).toBe(true);
      expect(await version()).toBe(antes + 1);
      expect(
        await intentar(
          empresa,
          "update grupo_de_elecciones set aparece_en_la_guia = false where id = $1",
          [g],
        ),
      ).toBeNull();
      expect(await marca(g)).toBe(false);
    });

    it("aislamiento: otra empresa no ve ni marca el grupo (RLS)", async () => {
      const otra = (await crearEmpresaActiva(entorno)).empresa;
      const g = await grupoDeBase(dueno, empresa, producto, { clase: "INCLUIDA", nombre: "Pan2" });
      const s = await comoApp(otra);
      try {
        const r = await s.intentar(
          "update grupo_de_elecciones set aparece_en_la_guia = true where id = $1 returning id",
          [g],
        );
        expect(r.ok && r.rows.length).toBe(0);
      } finally {
        await s.cerrar();
      }
      expect(await marca(g)).toBe(false);
    });

    it("la app NO recibe más que lo ya otorgado: la clase y el producto del grupo siguen sin poder cambiarse", async () => {
      const g = await grupoDeBase(dueno, empresa, producto, { clase: "INCLUIDA", nombre: "Pan3" });
      expect(
        await intentar(
          empresa,
          "update grupo_de_elecciones set clase = 'ADICIONAL' where id = $1",
          [g],
        ),
      ).toMatch(/^42501/);
      expect(
        await intentar(empresa, "update grupo_de_elecciones set version = 99 where id = $1", [g]),
      ).toMatch(/^42501/);
    });

    it("el rol público lee la marca junto a las demás columnas del grupo de la carta en línea, y nada más de lo que ya leía", async () => {
      const filas = await dueno.query<{ columna: string }>(
        `select column_name as columna from information_schema.column_privileges
          where grantee = 'pedernal_publico' and table_name = 'grupo_de_elecciones' and privilege_type = 'SELECT'
          order by column_name`,
      );
      expect(filas.rows.map((f) => f.columna)).toEqual([
        "activo",
        "aparece_en_la_guia",
        "clase",
        "empresa_id",
        "es_obligatorio",
        "id",
        "nombre",
        "orden",
        "producto_id",
        "se_muestra_en_vidriera",
      ]);
      const publico = await SesionDePrueba.abrir(propia.base, "pedernal_publico", null);
      try {
        const r = await publico.intentar("select aparece_en_la_guia from grupo_de_elecciones");
        expect(r.ok && r.rows.length).toBe(0); // sin código de carta no ve ninguna fila
        const u = await publico.intentar(
          "update grupo_de_elecciones set aparece_en_la_guia = true",
        );
        expect(u.ok).toBe(false);
      } finally {
        await publico.cerrar();
      }
    });
  });

  describe("reversión", () => {
    it("el script existe, pide confirmación con datos y no usa CASCADE", async () => {
      const texto = await readFile(join(CARPETA, REVERSION), "utf8");
      expect(texto).toContain("pedernal.confirmar_reversion");
      expect(texto).toContain("DESTRUCTIVA");
      expect(texto).not.toMatch(/DROP[^;]*CASCADE/i);
    });

    it("sin confirmación frena si hay grupos marcados; con ella revierte, se puede repetir y volver a aplicar (todo dentro de una transacción que se deshace)", async () => {
      const migracion = await readFile(
        join(import.meta.dirname, "../../migraciones/0127_grupo_en_la_guia_de_la_carta.sql"),
        "utf8",
      );
      const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
      const g = await grupoDeBase(dueno, empresa, producto, {
        clase: "INCLUIDA",
        nombre: "Marcado",
      });
      await dueno.query("update grupo_de_elecciones set aparece_en_la_guia = true where id = $1", [
        g,
      ]);
      const c = new pg.Client({ connectionString: propia.base.dueno });
      await c.connect();
      await revertirElRenombre(c);
      try {
        const registro = () =>
          c
            .query<{ n: number }>(
              "select count(*)::int as n from migracion where nombre like '0127_%'",
            )
            .then((r) => r.rows[0]?.n);
        expect(await registro()).toBe(1);
        // Con un grupo marcado y sin confirmar: frena y no cambia nada.
        await c.query("begin");
        await expect(c.query(reversion)).rejects.toMatchObject({ code: "55000" });
        await c.query("rollback");
        await c.query("begin");
        await c.query("set local lock_timeout = '60s'");
        await c.query("set local pedernal.confirmar_reversion = 'SI'");
        await c.query(reversion);
        await c.query(reversion);
        const fuera = await c.query(
          `select (select count(*) from information_schema.columns where table_name = 'grupo_de_elecciones' and column_name = 'aparece_en_la_guia')::int as c,
                  (select count(*) from pg_constraint where conname = 'grupo_de_elecciones_guia_ck')::int as k`,
        );
        expect(fuera.rows[0]).toEqual({ c: 0, k: 0 });
        expect(await registro()).toBe(0);
        await c.query(migracion);
        const dentro = await c.query<{ c: number }>(
          `select count(*)::int as c from information_schema.columns where table_name = 'grupo_de_elecciones' and column_name = 'aparece_en_la_guia'`,
        );
        expect(dentro.rows[0]?.c).toBe(1);
      } finally {
        await c.query("rollback").catch(() => undefined);
        await c.end();
      }
    });

    it("sin ningún grupo marcado la reversión corre sin confirmación", async () => {
      await dueno.query("update grupo_de_elecciones set aparece_en_la_guia = false");
      const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
      const c = new pg.Client({ connectionString: propia.base.dueno });
      await c.connect();
      try {
        await c.query("begin");
        await c.query("set local lock_timeout = '60s'");
        await c.query(reversion);
        await c.query("rollback");
      } finally {
        await c.query("rollback").catch(() => undefined);
        await c.end();
      }
    });
  });
});
