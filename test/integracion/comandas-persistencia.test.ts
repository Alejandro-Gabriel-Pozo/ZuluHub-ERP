import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  COLUMNAS_DE_COMANDAS,
  ERRORES_DE_COMANDAS_POR_RESTRICCION,
} from "../../src/modulos/comandas/publico";
import type { BaseDePruebas } from "./global";

/**
 * El esquema de comandas (0038) contra lo que el código dice de él: las columnas de cada tabla, y que TODA restricción de la base (y cada una que lanza un
 * disparador de comandas) tenga su traducción a un error de negocio, y que ninguna traducción apunte a algo que no existe. Además, toda única de una tabla
 * de empresa incluye `empresa_id` y toda clave foránea entre tablas de empresa es compuesta.
 */

const base = inject("baseDePruebas");
const TABLAS = Object.keys(COLUMNAS_DE_COMANDAS);

describe.skipIf(base === null)("comandas: la persistencia contra el esquema real", () => {
  let c: pg.Client;
  beforeAll(async () => {
    c = new pg.Client({ connectionString: (base as BaseDePruebas).dueno });
    await c.connect();
  });
  afterAll(async () => {
    await c.end();
  });

  it("las columnas de cada tabla, y su orden, son las que declara el código", async () => {
    for (const tabla of TABLAS) {
      const { rows } = await c.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
        [tabla],
      );
      expect(
        rows.map((r) => r.column_name),
        tabla,
      ).toEqual([...COLUMNAS_DE_COMANDAS[tabla as keyof typeof COLUMNAS_DE_COMANDAS]]);
    }
  });

  it("cada restricción de la base y cada una que lanza un disparador de comandas tiene su traducción, y no sobra ninguna", async () => {
    const { rows } = await c.query<{ nombre: string }>(
      `select conname as nombre from pg_constraint
        where connamespace = 'public'::regnamespace and contype <> 'n' and conrelid::regclass::text = any($1)
       union
       select indexname from pg_indexes where schemaname = 'public' and tablename = any($1) and indexdef like 'CREATE UNIQUE%'`,
      [TABLAS],
    );
    const sql = await readFile(
      join(import.meta.dirname, "../../migraciones/0038_salon.sql"),
      "utf8",
    );
    // De 0038 solo la parte de comandas: desde sus tablas hasta los disparadores de las tablas de impresión.
    const desde = sql.indexOf("-- COMANDAS: contador y envíos");
    const hasta = sql.indexOf("-- Disparadores: alta, cambio, versión y solo inserción");
    expect(desde).toBeGreaterThan(0);
    expect(hasta).toBeGreaterThan(desde);
    const deDisparadores = [...sql.slice(desde, hasta).matchAll(/CONSTRAINT = '(\w+)'/g)].map(
      (m) => m[1] as string,
    );
    expect(deDisparadores.length).toBeGreaterThan(15);
    // 0104 (nota libre) reemplaza tres disparadores de 0038 y suma reglas nuevas: sus nombres también se declaran.
    const sql0104 = await readFile(
      join(import.meta.dirname, "../../migraciones/0104_nota_libre_en_la_linea_de_comanda.sql"),
      "utf8",
    );
    const deNota = [...sql0104.matchAll(/CONSTRAINT = '(\w+)'/g)].map((m) => m[1] as string);
    expect(deNota).toEqual(expect.arrayContaining(["renglon_nota_distinta"]));
    // 0260 (anulaciones posteriores): su disparador de alta lanza su propia restricción.
    const sql0260 = await readFile(
      join(import.meta.dirname, "../../migraciones/0260_anulacion_posterior.sql"),
      "utf8",
    );
    const deAnulaciones = [...sql0260.matchAll(/CONSTRAINT = '(\w+)'/g)].map((m) => m[1] as string);
    expect(deAnulaciones).toEqual(["anulacion_posterior_linea_anulada"]);
    // 0261 (precuenta): su disparador de alta lanza su propia restricción.
    const sql0261 = await readFile(
      join(import.meta.dirname, "../../migraciones/0261_precuenta_y_cuenta_mostrada.sql"),
      "utf8",
    );
    const dePrecuenta = [...sql0261.matchAll(/CONSTRAINT = '(precuenta_\w+)'/g)].map(
      (m) => m[1] as string,
    );
    expect(dePrecuenta).toEqual(["precuenta_de_su_sucursal"]);
    const existentes = new Set([
      ...rows.map((r) => r.nombre),
      ...deDisparadores,
      ...deNota,
      ...deAnulaciones,
      ...dePrecuenta,
    ]);
    const traducidas = new Set(Object.keys(ERRORES_DE_COMANDAS_POR_RESTRICCION));
    expect(
      [...existentes].filter((n) => !traducidas.has(n)).sort(),
      "restricciones sin traducción declarada",
    ).toEqual([]);
    expect(
      [...traducidas].filter((n) => !existentes.has(n)).sort(),
      "traducciones de restricciones que no existen",
    ).toEqual([]);
  });

  it("toda única de una tabla de empresa incluye `empresa_id` (salvo las claves primarias)", async () => {
    const { rows } = await c.query<{ indice: string; def: string }>(
      `select indexname as indice, indexdef as def from pg_indexes
        where schemaname = 'public' and tablename = any($1) and indexdef like 'CREATE UNIQUE%' and indexname not like '%_pkey'`,
      [TABLAS],
    );
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.filter((r) => !r.def.includes("empresa_id")).map((r) => r.indice)).toEqual([]);
  });

  it("toda clave foránea entre tablas de empresa es compuesta con `empresa_id` (una fila no puede apuntar a otra empresa)", async () => {
    const { rows } = await c.query<{ nombre: string; def: string }>(
      `select conname as nombre, pg_get_constraintdef(oid) as def from pg_constraint
        where connamespace = 'public'::regnamespace and contype = 'f' and conrelid::regclass::text = any($1)`,
      [TABLAS],
    );
    const entreTablasDeEmpresa = rows.filter((r) => !/REFERENCES (empresa|persona)\(/.test(r.def));
    expect(entreTablasDeEmpresa.length).toBeGreaterThan(10);
    expect(
      entreTablasDeEmpresa.filter((r) => !r.def.includes("empresa_id")).map((r) => r.nombre),
    ).toEqual([]);
  });
});
