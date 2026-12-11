import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * 0169 («Mayor precio primero» de una familia) contra una base real, con base PROPIA (la reversión hace DDL). Solo AGREGA una columna booleana NOT NULL con DEFAULT apagado y dos permisos de columna: lo que
 * ya existía queda apagado (el orden de alta de siempre), la aplicación puede cambiarla en una familia de SU empresa, el rol público la lee y no la escribe, la migración no se aplica dos veces y la reversión
 * FRENA si alguna familia la tiene encendida y, sin ellas, deshace todo y se puede volver a aplicar. Previene: perder lo que eligió una persona y que una empresa cambie la familia de otra.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const NOMBRE = "0169_familia_con_mayor_precio_primero.sql";
const REVERSION = "reversiones/0169_revertir_familia_con_mayor_precio_primero.sql";

describe.skipIf(base === null)("migración 0169: mayor precio primero de la familia", () => {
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
      [id, e, nombreUnico("Vinos")],
    );
    return id;
  };
  const poner = (e: string, f: string, encendido: boolean) =>
    intentar(
      e,
      "update familia_de_producto set mayor_precio_primero = $3::boolean where id = $2 and empresa_id = $1",
      [e, f, encendido],
    );
  const leer = async (f: string) =>
    (
      await dueno.query<{ mayor_precio_primero: boolean; version: number }>(
        "select mayor_precio_primero, version from familia_de_producto where id = $1",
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

  it("una familia que ya existía queda apagada (el orden de alta de siempre) y la columna no admite NULL", async () => {
    const f = await familia(empresa);
    expect(await leer(f)).toMatchObject({ mayor_precio_primero: false });
    await expect(
      dueno.query("update familia_de_producto set mayor_precio_primero = null where id = $1", [f]),
    ).rejects.toThrow(/not-null|null value/i);
  });

  it("cambiarla sube la versión de la familia (el control de versión cubre el cambio), repetirlo deja el mismo estado y otra empresa no la ve ni la toca", async () => {
    const f = await familia(empresa);
    const antes = await leer(f);
    expect(await poner(empresa, f, true)).toBe(1);
    expect(await poner(otra, f, false)).toBe(0);
    const encendida = await leer(f);
    expect(encendida?.mayor_precio_primero).toBe(true);
    expect(encendida?.version).toBe((antes?.version ?? 0) + 1);
    // Fijar el mismo estado otra vez no cambia el valor: es un estado, no un alternar.
    expect(await poner(empresa, f, true)).toBe(1);
    expect((await leer(f))?.mayor_precio_primero).toBe(true);
  });

  it("el rol público lee la columna y no la escribe; la aplicación la escribe pero no la da en el alta ni puede cambiar la identidad de la familia", async () => {
    const lee = await dueno.query<{ s: boolean; u: boolean; i: boolean; au: boolean }>(
      `select has_column_privilege('pedernal_publico', 'public.familia_de_producto', 'mayor_precio_primero', 'SELECT') as s,
              has_column_privilege('pedernal_publico', 'public.familia_de_producto', 'mayor_precio_primero', 'UPDATE') as u,
              has_column_privilege('pedernal_app', 'public.familia_de_producto', 'mayor_precio_primero', 'INSERT') as i,
              has_column_privilege('pedernal_app', 'public.familia_de_producto', 'mayor_precio_primero', 'UPDATE') as au`,
    );
    expect(lee.rows[0]).toEqual({ s: true, u: false, i: false, au: true });
    const f = await familia(empresa);
    expect(
      await intentar(empresa, "update familia_de_producto set empresa_id = $2 where id = $1", [
        f,
        otra,
      ]),
    ).toMatch(/^42501/);
  });

  it("la reversión FRENA si hay una familia encendida y no cambia nada", async () => {
    const f = await familia(empresa);
    await poner(empresa, f, true);
    await dueno.query("BEGIN");
    try {
      await expect(dueno.query(sql.reversion)).rejects.toThrow(
        /con «Mayor precio primero» encendido/,
      );
    } finally {
      await dueno.query("ROLLBACK");
    }
    expect((await leer(f))?.mayor_precio_primero).toBe(true);
  });

  it("sin ninguna encendida la reversión deshace todo, se repite sin efecto, se vuelve a aplicar y aplicarla dos veces seguidas se frena", async () => {
    const limpia = await crearBaseAparte(base as BaseDePruebas);
    const otro = new pg.Client({ connectionString: limpia.base.dueno });
    await otro.connect();
    const columna = async () =>
      (
        await otro.query(
          "select 1 from information_schema.columns where table_name = 'familia_de_producto' and column_name = 'mayor_precio_primero'",
        )
      ).rowCount;
    try {
      expect(await columna()).toBe(1);
      await otro.query("BEGIN");
      await otro.query(sql.reversion);
      expect(await columna()).toBe(0);
      expect(
        (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
      ).toBe(0);
      await otro.query(sql.reversion);
      await otro.query(sql.migracion);
      expect(await columna()).toBe(1);
      await expect(otro.query(sql.migracion)).rejects.toThrow(/0169 ya está aplicada/);
    } finally {
      await otro.query("ROLLBACK");
      await otro.end();
      await limpia.destruir();
    }
  });
});
