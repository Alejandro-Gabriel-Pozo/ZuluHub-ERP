import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  COLUMNAS_DE_CATALOGO,
  ERRORES_DE_CATALOGO_POR_RESTRICCION,
} from "../../src/modulos/catalogo/publico";
import type { BaseDePruebas } from "./global";
import { nombreDesdeElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * El esquema del catálogo (0025) contra lo que el código dice de él: las columnas de cada tabla, y que TODA restricción de la base (y cada
 * restricción que lanzan sus disparadores) tenga su traducción a un error de negocio, y que ninguna traducción apunte a algo que no existe.
 * Además, toda única de una tabla de empresa incluye `empresa_id` (un valor repetido no revela que existe en OTRA empresa).
 */

const base = inject("baseDePruebas");
const TABLAS = Object.keys(COLUMNAS_DE_CATALOGO);

describe.skipIf(base === null)("catálogo: la persistencia contra el esquema real", () => {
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
      ).toEqual([...COLUMNAS_DE_CATALOGO[tabla as keyof typeof COLUMNAS_DE_CATALOGO]]);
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
    // Las restricciones que lanzan los disparadores del catálogo: las de 0025, las de la carta pública (0043), las de la clasificación comercial (0045 y 0046), la de la cuenta de la portada (0124) y la de la cuenta de la foto del producto (0179).
    const migraciones = await Promise.all(
      [
        "0025_catalogo.sql",
        "0043_carta_publica.sql",
        "0045_clasificacion_comercial.sql",
        "0046_clasificacion_de_producto.sql",
        "0079_familias_de_productos.sql",
        "0080_aplicacion_de_precio_de_familia.sql",
        "0081_orden_y_destacado_de_la_carta.sql",
        "0102_cuentas_de_imagen_declaradas.sql",
        "0124_portada_de_la_carta.sql",
        "0126_ficha_de_opcion.sql",
        "0170_cambio_de_clase_vendible_reventa.sql",
        "0179_foto_de_producto.sql",
        "0212_conjunto_en_la_carta.sql",
      ].map((archivo) => readFile(join(import.meta.dirname, "../../migraciones", archivo), "utf8")),
    );
    // De 0181 (combos), solo el contenido: los disparadores de los sellos de la línea de la cuenta son de ventas (los traduce su prueba).
    const combos = await readFile(
      join(import.meta.dirname, "../../migraciones", "0181_combos.sql"),
      "utf8",
    );
    migraciones.push(combos.split("-- Disparadores de los sellos de la línea")[0] ?? "");
    // Y de 0189 (medidas de un plato del combo), lo mismo: el sello de la línea (M4) es de ventas.
    const medidas = await readFile(
      join(import.meta.dirname, "../../migraciones", "0189_medidas_de_un_plato_del_combo.sql"),
      "utf8",
    );
    migraciones.push(medidas.split("-- C5 de 0181 + M4")[0] ?? "");
    const deDisparadores = migraciones.flatMap((sql) =>
      [...sql.matchAll(/CONSTRAINT = '(\w+)'/g)].map((m) => nombreDesdeElRenombre(m[1] as string)),
    );
    expect(deDisparadores.length).toBeGreaterThan(20);
    const existentes = new Set([...rows.map((r) => r.nombre), ...deDisparadores]);
    const traducidas = new Set(Object.keys(ERRORES_DE_CATALOGO_POR_RESTRICCION));
    expect(
      [...existentes].filter((n) => !traducidas.has(n)).sort(),
      "restricciones sin traducción declarada",
    ).toEqual([]);
    expect(
      [...traducidas].filter((n) => !existentes.has(n)).sort(),
      "traducciones de restricciones que no existen",
    ).toEqual([]);
  });

  it("toda única de una tabla de empresa incluye `empresa_id` (salvo la clave primaria por `id`, la tabla global de unidades el código de la carta, único en toda la plataforma, y el nombre de su dirección, único por marca)", async () => {
    const { rows } = await c.query<{ tabla: string; indice: string; def: string }>(
      `select tablename as tabla, indexname as indice, indexdef as def from pg_indexes
        where schemaname = 'public' and tablename = any($1) and indexdef like 'CREATE UNIQUE%' and indexname not like '%_pkey'`,
      [TABLAS.filter((t) => t !== "unidad_de_medida")],
    );
    expect(rows.length).toBeGreaterThan(15);
    // La única excepción, con su motivo (0043, carta real §3.2): el código es la llave pública del QR y tiene que ser único en TODA la plataforma.
    // Y el nombre de la dirección (0123): único por MARCA, la dueña del host compartido; un nombre tomado es una dirección pública (ver `catalogo.test.ts`, «la premisa de vidriera_publica_nombre_de_direccion_uk»).
    expect(rows.filter((r) => !r.def.includes("empresa_id")).map((r) => r.indice)).toEqual([
      "vidriera_publica_codigo_uk",
      "vidriera_publica_nombre_de_direccion_uk",
    ]);
  });

  it("toda clave foránea entre tablas de empresa es compuesta con `empresa_id` (una fila no puede apuntar a otra empresa)", async () => {
    const { rows } = await c.query<{ nombre: string; def: string }>(
      `select conname as nombre, pg_get_constraintdef(oid) as def from pg_constraint
        where connamespace = 'public'::regnamespace and contype = 'f' and conrelid::regclass::text = any($1)`,
      [TABLAS],
    );
    const entreTablasDeEmpresa = rows.filter(
      // `marca` (0123): la marca de la empresa de la carta, que fija un disparador; no es una tabla de empresa.
      (r) => !/REFERENCES (empresa|persona|unidad_de_medida|marca)\(/.test(r.def),
    );
    expect(entreTablasDeEmpresa.length).toBeGreaterThan(10);
    expect(
      entreTablasDeEmpresa.filter((r) => !r.def.includes("empresa_id")).map((r) => r.nombre),
    ).toEqual([]);
  });
});
