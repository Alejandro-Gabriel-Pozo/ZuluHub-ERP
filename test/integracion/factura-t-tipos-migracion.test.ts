import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { TIPOS_DE_COMPROBANTE_T } from "../../src/primitivas/comprobante-fiscal/tipos-de-factura-t";
import { TIPOS_DE_COMPROBANTE } from "../../src/modulos/fiscal/publico";
import { crearBaseAparte } from "./entorno";
import { crearMundo, crearPuntoDeVenta, crearSerie, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0167 (PR-FIS-T, T1; DEC-FIS-036): la base admite los tres tipos de la Factura T (195, 196 y 197) en el comprobante y en la serie, y nada más. Base PROPIA (la reversión hace DDL). Solo RELAJA dos controles: lo que ya
 * existía sigue igual, la lista de la base repite EXACTO la del dominio (nueve más tres), un tipo inventado o con otra ortografía se rechaza, la migración no se aplica dos veces y la reversión FRENA si hay una serie con un tipo T y,
 * sin ella, restituye los controles de antes, se repite sin efecto y se puede volver a aplicar. Previene: un tipo T mal escrito que se cuela, una T que no tenga serie de numeración el día que se emita, y una reversión que deje filas
 * que los controles viejos no admiten.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const NOMBRE = "0167_factura_t_tipos_de_comprobante.sql";
const REVERSION = "reversiones/0167_revertir_factura_t_tipos_de_comprobante.sql";

describe.skipIf(base === null)("migración 0167: tipos de la Factura T", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let sql: { migracion: string; reversion: string };
  let numero = 100;

  const tipos = async (control: string): Promise<string[]> => {
    const { rows } = await dueno.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1",
      [control],
    );
    return [...new Set([...(rows[0]?.def.matchAll(/'([A-Z_]+)'::text/g) ?? [])].map((x) => x[1]))]
      .filter((t): t is string => t !== undefined)
      .sort();
  };
  const serieNueva = async (tipo: string) => {
    const pv = await crearPuntoDeVenta(dueno, m, { numero: numero++ });
    await crearSerie(dueno, m.empresa, pv, m.emisor, tipo);
    return pv;
  };

  beforeAll(async () => {
    propia = await crearBaseAparte(base as BaseDePruebas);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    sql = {
      migracion: await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8"),
      reversion: await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"),
    };
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  it("los dos controles de la base repiten EXACTO el dominio: los nueve de siempre más los tres de la Factura T", async () => {
    const esperado = [...TIPOS_DE_COMPROBANTE, ...TIPOS_DE_COMPROBANTE_T].sort();
    expect(await tipos("comprobante_tipo_ck")).toEqual(esperado);
    expect(await tipos("serie_tipo_ck")).toEqual(esperado);
  });

  it("una serie de numeración admite cada tipo T y cada uno de los nueve de siempre", async () => {
    for (const tipo of [...TIPOS_DE_COMPROBANTE_T, ...TIPOS_DE_COMPROBANTE]) {
      await serieNueva(tipo);
    }
    const { rows } = await dueno.query<{ n: string }>(
      "select count(*)::text as n from serie_comprobante where empresa_id = $1",
      [m.empresa],
    );
    expect(Number(rows[0]?.n)).toBe(12);
  });

  it("un tipo inventado, con otra ortografía o de otro régimen lo rechaza la base", async () => {
    for (const malo of [
      "FACTURA_Z",
      "factura_t",
      "FACTURA_T ",
      "NOTA_DE_DEBITO_T",
      "TIQUE",
      "TIQUE_FACTURA_A",
      "FACTURA_E",
    ]) {
      const pv = await crearPuntoDeVenta(dueno, m, { numero: numero++ });
      await dueno.query("BEGIN");
      try {
        const error = await dueno
          .query(
            `insert into serie_comprobante (empresa_id, punto_de_venta_id, emisor_id, tipo_comprobante, ultimo_numero, ambiente)
             values ($1, $2, $3, $4, 0, 'HOMOLOGACION')`,
            [m.empresa, pv, m.emisor, malo],
          )
          .then(
            () => null,
            (e: { code?: string; constraint?: string }) => e,
          );
        expect(error, malo).not.toBeNull();
        expect({ codigo: error?.code, restriccion: error?.constraint }, malo).toEqual({
          codigo: "23514",
          restriccion: "serie_tipo_ck",
        });
      } finally {
        await dueno.query("ROLLBACK");
      }
    }
  });

  it("la clase sigue concordando con el tipo: `comprobante_clase_tipo_ck` vale para la letra T sin cambios (no se tocó)", async () => {
    const { rows } = await dueno.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'comprobante_clase_tipo_ck'",
    );
    expect(rows[0]?.def).toMatch(/clase .*"?right"?\(tipo_comprobante, 1\)/);
    for (const [tipo, clase] of [
      ["FACTURA_T", "FACTURA"],
      ["NOTA_DEBITO_T", "NOTA_DEBITO"],
      ["NOTA_CREDITO_T", "NOTA_CREDITO"],
    ] as const) {
      const r = await dueno.query<{ ok: boolean }>(
        "select ($1::text = $2::text || '_' || right($1::text, 1)) as ok",
        [tipo, clase],
      );
      expect(r.rows[0]?.ok, tipo).toBe(true);
    }
  });

  it("la reversión FRENA si hay una serie con un tipo T y no cambia nada", async () => {
    await serieNueva("NOTA_CREDITO_T");
    await dueno.query("BEGIN");
    try {
      await expect(dueno.query(sql.reversion)).rejects.toThrow(/series con tipos de la factura T/);
    } finally {
      await dueno.query("ROLLBACK");
    }
    expect(await tipos("serie_tipo_ck")).toContain("NOTA_CREDITO_T");
  });

  it("sin filas T la reversión restituye los controles, se repite sin efecto, se vuelve a aplicar y aplicarla dos veces seguidas se frena", async () => {
    const limpia = await crearBaseAparte(base as BaseDePruebas);
    const otro = new pg.Client({ connectionString: limpia.base.dueno });
    await otro.connect();
    const lista = async (control: string) =>
      (
        await otro.query<{ def: string }>(
          "select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1",
          [control],
        )
      ).rows[0]?.def ?? "";
    try {
      expect(await lista("serie_tipo_ck")).toContain("FACTURA_T");
      await otro.query("BEGIN");
      await otro.query(sql.reversion);
      expect(await lista("serie_tipo_ck")).not.toContain("_T'");
      expect(await lista("comprobante_tipo_ck")).not.toContain("_T'");
      expect(await lista("comprobante_tipo_ck")).toContain("NOTA_CREDITO_C");
      expect(
        (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
      ).toBe(0);
      await otro.query(sql.reversion);
      await otro.query(sql.migracion);
      expect(await lista("serie_tipo_ck")).toContain("NOTA_DEBITO_T");
      expect(await lista("comprobante_tipo_ck")).toContain("NOTA_DEBITO_T");
      await expect(otro.query(sql.migracion)).rejects.toThrow(/0167 no se repite/);
    } finally {
      await otro.query("ROLLBACK");
      await otro.end();
      await limpia.destruir();
    }
  });
});
