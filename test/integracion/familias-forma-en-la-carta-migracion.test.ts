import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { FORMAS_DE_LA_FAMILIA_EN_LA_CARTA } from "../../src/capacidades/experiencia/vidriera/formas-de-familia";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";
import { revertirElRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * 0163 (selector de cómo se muestra una familia en la carta) contra una base real, con base PROPIA (la reversión hace DDL). Solo AGREGA una columna opcional con su CHECK de valores cerrados y dos permisos de
 * columna: la aplicación puede cambiar la forma de una familia de SU empresa, el rol público la lee y no la escribe, lo que ya existía queda en NULL (la regla automática), el CHECK repite la lista de TypeScript
 * (una regla, un lugar), la migración no se aplica dos veces y la reversión FRENA si hay una forma elegida y, sin ellas, deshace todo y se puede volver a aplicar. Previene: perder lo que eligió una persona,
 * una forma que la carta no sabe dibujar y que una empresa cambie la familia de otra.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const NOMBRE = "0163_forma_de_la_familia_en_la_carta.sql";
const REVERSION = "reversiones/0163_revertir_forma_de_la_familia_en_la_carta.sql";

describe.skipIf(base === null)("migración 0163: forma de la familia en la carta", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let empresa: string;
  let otra: string;
  let sql: { migracion: string; reversion: string };

  const comoApp = (e: string) =>
    SesionDePrueba.abrir(propia.base, "pedernal_app", comoEmpresa(e as never));
  /** Corre una sentencia como la aplicación de esa empresa; devuelve cuántas filas tocó o el error (`codigo:restriccion`). */
  const intentar = async (
    e: string,
    texto: string,
    p: unknown[] = [],
  ): Promise<number | string> => {
    const s = await comoApp(e);
    try {
      const r = await s.intentar(texto, p);
      if (!r.ok) return `${r.codigo}:${r.restriccion ?? ""}`;
      await s.confirmar();
      return r.filas;
    } finally {
      await s.cerrar();
    }
  };
  const familia = async (e: string): Promise<string> => {
    const id = randomUUID();
    await dueno.query(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, lower($3))",
      [id, e, nombreUnico("Gaseosa")],
    );
    return id;
  };
  const poner = (e: string, f: string, forma: string | null) =>
    intentar(
      e,
      "update familia_de_producto set forma_en_la_vidriera = $3::text where id = $2 and empresa_id = $1",
      [e, f, forma],
    );
  const leer = async (f: string) =>
    (
      await dueno.query<{ forma_en_la_vidriera: string | null; version: number }>(
        "select forma_en_la_vidriera, version from familia_de_producto where id = $1",
        [f],
      )
    ).rows[0];

  beforeAll(async () => {
    propia = await crearBaseAparte(base as BaseDePruebas);
    entorno = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    empresa = (await crearEmpresaActiva(entorno)).empresa;
    otra = (await crearEmpresaActiva(entorno)).empresa;
    sql = {
      migracion: await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8"),
      reversion: await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"),
    };
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  it("una familia que ya existía queda sin forma (NULL: rige la regla automática)", async () => {
    const f = await familia(empresa);
    expect(await leer(f)).toMatchObject({ forma_en_la_vidriera: null });
  });

  it("el CHECK repite EXACTO la lista de TypeScript: cada forma entra y cualquier otra la rechaza la base", async () => {
    const f = await familia(empresa);
    for (const forma of FORMAS_DE_LA_FAMILIA_EN_LA_CARTA) {
      expect(await poner(empresa, f, forma), forma).toBe(1);
    }
    for (const mala of ["descripcion", "AUTOMATICO", "LISTA", ""]) {
      expect(await poner(empresa, f, mala), mala).toMatch(/23514:familia_forma_en_la_vidriera_ck/);
    }
    expect(await poner(empresa, f, null)).toBe(1);
  });

  it("cambiar la forma sube la versión de la familia (el control de versión cubre el cambio) y otra empresa no la ve ni la toca", async () => {
    const f = await familia(empresa);
    const antes = await leer(f);
    expect(await poner(empresa, f, "TABLA")).toBe(1);
    expect(await poner(otra, f, "EN_FILA")).toBe(0);
    const despues = await leer(f);
    expect(despues?.forma_en_la_vidriera).toBe("TABLA");
    expect(despues?.version).toBe((antes?.version ?? 0) + 1);
  });

  it("el rol público lee la columna y no la escribe; la aplicación la escribe pero no puede cambiar la identidad de la familia", async () => {
    const lee = await dueno.query<{ s: boolean; u: boolean; i: boolean }>(
      `select has_column_privilege('pedernal_publico', 'public.familia_de_producto', 'forma_en_la_vidriera', 'SELECT') as s,
              has_column_privilege('pedernal_publico', 'public.familia_de_producto', 'forma_en_la_vidriera', 'UPDATE') as u,
              has_column_privilege('pedernal_app', 'public.familia_de_producto', 'forma_en_la_vidriera', 'INSERT') as i`,
    );
    expect(lee.rows[0]).toEqual({ s: true, u: false, i: false });
    const f = await familia(empresa);
    expect(
      await intentar(empresa, "update familia_de_producto set empresa_id = $2 where id = $1", [
        f,
        otra,
      ]),
    ).toMatch(/^42501/);
  });

  it("la reversión FRENA si hay una forma elegida y no cambia nada", async () => {
    const f = await familia(empresa);
    await poner(empresa, f, "DESCRIPCION");
    await dueno.query("BEGIN");
    await revertirElRenombre(dueno);
    try {
      await expect(dueno.query(sql.reversion)).rejects.toThrow(/con una forma elegida en la carta/);
    } finally {
      await dueno.query("ROLLBACK");
    }
    expect((await leer(f))?.forma_en_la_vidriera).toBe("DESCRIPCION");
  });

  it("sin formas elegidas la reversión deshace todo, se repite sin efecto, se vuelve a aplicar y aplicarla dos veces seguidas se frena", async () => {
    const limpia = await crearBaseAparte(base as BaseDePruebas);
    const otro = new pg.Client({ connectionString: limpia.base.dueno });
    await otro.connect();
    await revertirElRenombre(otro);
    const columna = async () =>
      (
        await otro.query(
          "select 1 from information_schema.columns where table_name = 'familia_de_producto' and column_name = 'forma_en_la_carta'",
        )
      ).rowCount;
    const check = async () =>
      (
        await otro.query(
          "select 1 from pg_constraint where conname = 'familia_forma_en_la_carta_ck'",
        )
      ).rowCount;
    try {
      expect(await columna()).toBe(1);
      expect(await check()).toBe(1);
      await otro.query("BEGIN");
      await otro.query(sql.reversion);
      expect(await columna()).toBe(0);
      expect(await check()).toBe(0);
      expect(
        (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
      ).toBe(0);
      await otro.query(sql.reversion);
      await otro.query(sql.migracion);
      expect(await columna()).toBe(1);
      expect(await check()).toBe(1);
      await expect(otro.query(sql.migracion)).rejects.toThrow(/0163 ya está aplicada/);
    } finally {
      await otro.query("ROLLBACK");
      await otro.end();
      await limpia.destruir();
    }
  });
});
