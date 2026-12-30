import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  COLUMNAS_DE_VENTAS,
  ERRORES_DE_VENTAS_POR_RESTRICCION,
} from "../../src/modulos/ventas/publico";
import type { BaseDePruebas } from "./global";

/**
 * El esquema de ventas (0028) contra lo que el código dice de él: las columnas de cada tabla, y que TODA restricción de la base (y cada
 * restricción que lanzan sus disparadores) tenga su traducción a un error de negocio, y que ninguna traducción apunte a algo que no existe.
 * Además, toda única de una tabla de empresa incluye `empresa_id` (un valor repetido no revela que existe en OTRA empresa).
 */

const base = inject("baseDePruebas");
const TABLAS = Object.keys(COLUMNAS_DE_VENTAS);

describe.skipIf(base === null)("ventas: la persistencia contra el esquema real", () => {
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
      ).toEqual([...COLUMNAS_DE_VENTAS[tabla as keyof typeof COLUMNAS_DE_VENTAS]]);
    }
  });

  it("cada restricción de la base y cada una que lanza un disparador tiene su traducción, y no sobra ninguna", async () => {
    const { rows } = await c.query<{ nombre: string }>(
      `select conname as nombre from pg_constraint
        where connamespace = 'public'::regnamespace and contype <> 'n' and conrelid::regclass::text = any($1)
       union
       select indexname from pg_indexes where schemaname = 'public' and tablename = any($1) and indexdef like 'CREATE UNIQUE%'`,
      [TABLAS],
    );
    const leer = (n: string) => readFile(join(import.meta.dirname, "../../migraciones", n), "utf8");
    // De 0038 (E7) solo la parte de ventas: lo que sigue a esta marca es de salón y comandas, que traducen lo suyo.
    const de0038 =
      (await leer("0038_salon.sql")).split("-- SALÓN: la mesa y sus casillas")[0] ?? "";
    // De 0181 (E8) solo los sellos de la línea: el contenido del combo es del catálogo, que traduce lo suyo.
    const de0181 =
      (await leer("0181_combos.sql")).split("-- Disparadores de los sellos de la línea")[1] ?? "";
    // De 0242 solo lo que protege a las tablas de ventas (un ticket incluido en una factura cargada).
    const de0242 =
      (await leer("0242_comprobante_cargado_a_cuenta.sql"))
        .split("-- Un ticket incluido en una factura vigente")[1]
        ?.split("-- Un comprobante con cargo")[0] ?? "";
    // 0248: la cuenta de una mesa dividida no queda sin platos (disparador de restricción sobre la línea).
    const de0246 = await leer("0248_cuenta_dividida_sin_platos.sql");
    // De 0254 solo lo que protege a las tablas de ventas: los cargos de la cuenta de la estadía los traduce Reservas.
    const de0254 =
      (await leer("0254_consumos_a_la_habitacion.sql"))
        .split("-- El ticket que nace cargado")[1]
        ?.split("-- Los disparadores de las noches")[0] ?? "";
    // De 0275 solo lo que protege a las tablas de ventas (facturar un ticket); el vínculo del cobro lo traduce ventas cargadas.
    const de0275 =
      (await leer("0275_ticket_en_una_sola_factura.sql")).split(
        "CREATE FUNCTION documento_de_ticket_sin_cobro_cargado",
      )[1] ?? "";
    const migracion = [
      ...(await Promise.all(
        [
          "0028_ventas.sql",
          "0029_facturacion.sql",
          "0036_ventas_sella_variante.sql",
          "0048_departamento_en_la_cuenta.sql",
          "0107_cliente_en_el_ticket.sql",
          "0119_servicio_de_sucursal.sql",
        ].map(leer),
      )),
      de0038,
      de0181,
      de0242,
      de0246,
      de0254,
      de0275,
    ].join("\n");
    const deDisparadores = [...migracion.matchAll(/CONSTRAINT = '(\w+)'/g)].map(
      (m) => m[1] as string,
    );
    expect(deDisparadores.length).toBeGreaterThan(30);
    const existentes = new Set([...rows.map((r) => r.nombre), ...deDisparadores]);
    const traducidas = new Set(Object.keys(ERRORES_DE_VENTAS_POR_RESTRICCION));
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
    const { rows } = await c.query<{ tabla: string; indice: string; def: string }>(
      `select tablename as tabla, indexname as indice, indexdef as def from pg_indexes
        where schemaname = 'public' and tablename = any($1) and indexdef like 'CREATE UNIQUE%' and indexname not like '%_pkey'`,
      [TABLAS],
    );
    expect(rows.length).toBeGreaterThan(10);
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
