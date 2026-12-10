import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * 0159 (FAM-1: «nombre dentro de la familia») contra una base real, con base PROPIA (la reversión hace DDL). Solo AGREGA dos columnas opcionales, sus CHECK, un índice único parcial y una política de UPDATE:
 * la aplicación puede poner el nombre en un miembro VIGENTE de SU empresa, pero no en uno quitado ni en otra empresa, ni nombre sin clave; el mismo nombre se repite entre familias, no dentro de una; y la reversión
 * FRENA si hay nombres cargados y, sin ellos, deshace todo y se puede volver a aplicar. Previene: perder nombres escritos por una persona, un nombre repetido en la familia y que una empresa edite la de otra.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const NOMBRE = "0159_nombre_en_la_familia.sql";
const REVERSION = "reversiones/0159_revertir_nombre_en_la_familia.sql";

describe.skipIf(base === null)("migración 0159: nombre dentro de la familia", () => {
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
  /** Una familia con dos miembros vigentes, armada con el rol dueño. */
  const armar = async (e: string) => {
    const familia = randomUUID();
    await dueno.query(
      "insert into familia_de_producto (id, empresa_id, nombre, nombre_clave) values ($1, $2, $3, lower($3))",
      [familia, e, nombreUnico("Gaseosa")],
    );
    const a = await productoDeBase(dueno, e);
    const b = await productoDeBase(dueno, e);
    for (const [i, p] of [a, b].entries()) {
      await dueno.query(
        "insert into miembro_de_familia (empresa_id, familia_id, producto_id, posicion, agregado_en) values ($1, $2, $3, $4, now())",
        [e, familia, p, i + 1],
      );
    }
    return { familia, a, b };
  };
  const poner = (e: string, f: string, p: string, nombre: string | null) =>
    intentar(
      e,
      "update miembro_de_familia set nombre_en_familia = $4::text, nombre_en_familia_clave = lower($4::text) where familia_id = $2 and producto_id = $3 and quitado_en is null and empresa_id = $1",
      [e, f, p, nombre],
    );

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

  it("las dos columnas nacen vacías para lo que ya había (los miembros existentes se ven con su nombre completo)", async () => {
    const f = await armar(empresa);
    const { rows } = await dueno.query(
      "select nombre_en_familia, nombre_en_familia_clave from miembro_de_familia where familia_id = $1",
      [f.familia],
    );
    expect(rows).toEqual([
      { nombre_en_familia: null, nombre_en_familia_clave: null },
      { nombre_en_familia: null, nombre_en_familia_clave: null },
    ]);
  });

  it("la aplicación pone el nombre en un miembro vigente de su empresa; otra empresa no ve ni toca esa fila", async () => {
    const f = await armar(empresa);
    expect(await poner(empresa, f.familia, f.a, "Zero")).toBe(1);
    expect(await poner(otra, f.familia, f.a, "Hackeado")).toBe(0);
    const { rows } = await dueno.query(
      "select nombre_en_familia from miembro_de_familia where familia_id = $1 and producto_id = $2",
      [f.familia, f.a],
    );
    expect(rows).toEqual([{ nombre_en_familia: "Zero" }]);
  });

  it("un miembro quitado queda congelado (no se le cambia el nombre) y el que quita no puede, de paso, cambiar el nombre a otro", async () => {
    const f = await armar(empresa);
    await dueno.query(
      "update miembro_de_familia set quitado_en = now() where familia_id = $1 and producto_id = $2",
      [f.familia, f.b],
    );
    expect(await poner(empresa, f.familia, f.b, "Light")).toBe(0);
    await expect(
      dueno.query(
        "update miembro_de_familia set nombre_en_familia = 'Light', nombre_en_familia_clave = 'light' where familia_id = $1 and producto_id = $2",
        [f.familia, f.b],
      ),
    ).rejects.toThrow();
  });

  it("la base rechaza nombre sin clave, clave sin nombre, un nombre de más de 55 y uno con caracteres fuera de la lista", async () => {
    const f = await armar(empresa);
    const cambiar = (texto: string) =>
      intentar(
        empresa,
        `update miembro_de_familia set ${texto} where familia_id = $1 and producto_id = $2 and quitado_en is null`,
        [f.familia, f.a],
      );
    expect(await cambiar("nombre_en_familia = 'Zero'")).toMatch(
      /23514:miembro_nombre_en_familia_clave_ck/,
    );
    expect(await cambiar("nombre_en_familia_clave = 'zero'")).toMatch(
      /23514:miembro_nombre_en_familia_clave_ck/,
    );
    expect(
      await cambiar(`nombre_en_familia = '${"a".repeat(56)}', nombre_en_familia_clave = 'a'`),
    ).toMatch(/23514:miembro_nombre_en_familia_ck/);
    expect(await cambiar("nombre_en_familia = '<b>', nombre_en_familia_clave = '<b>'")).toMatch(
      /23514:miembro_nombre_en_familia_ck/,
    );
    expect(
      await cambiar(`nombre_en_familia = '${"a".repeat(55)}', nombre_en_familia_clave = 'a'`),
    ).toBe(1);
  });

  it("el nombre es único dentro de la familia entre los vigentes; en otra familia o tras quitar al primero se puede repetir", async () => {
    const una = await armar(empresa);
    const otraFamilia = await armar(empresa);
    expect(await poner(empresa, una.familia, una.a, "Zero")).toBe(1);
    expect(await poner(empresa, una.familia, una.b, "zero")).toMatch(
      /23505:miembro_nombre_en_familia_uk/,
    );
    expect(await poner(empresa, otraFamilia.familia, otraFamilia.a, "Zero")).toBe(1);
    await dueno.query(
      "update miembro_de_familia set quitado_en = now() where familia_id = $1 and producto_id = $2",
      [una.familia, una.a],
    );
    expect(await poner(empresa, una.familia, una.b, "zero")).toBe(1);
  });

  it("la aplicación no puede cambiar otras columnas del miembro (la identidad no se toca)", async () => {
    const f = await armar(empresa);
    expect(
      await intentar(
        empresa,
        "update miembro_de_familia set posicion = 9 where familia_id = $1 and producto_id = $2",
        [f.familia, f.a],
      ),
    ).toMatch(/^42501/);
  });

  it("la reversión FRENA si hay nombres cargados y no cambia nada", async () => {
    const f = await armar(empresa);
    await poner(empresa, f.familia, f.a, "Zero");
    await dueno.query("BEGIN");
    try {
      await expect(dueno.query(sql.reversion)).rejects.toThrow(/con nombre dentro de la familia/);
    } finally {
      await dueno.query("ROLLBACK");
    }
    const { rows } = await dueno.query<{ n: number }>(
      "select count(*)::int as n from miembro_de_familia where nombre_en_familia is not null",
    );
    expect(rows[0]?.n).toBeGreaterThanOrEqual(1);
  });

  it("sin nombres cargados la reversión deshace todo, se repite sin efecto y se vuelve a aplicar", async () => {
    const limpia = await crearBaseAparte(base as BaseDePruebas);
    const otro = new pg.Client({ connectionString: limpia.base.dueno });
    await otro.connect();
    const columnas = async () =>
      (
        await otro.query<{ column_name: string }>(
          "select column_name from information_schema.columns where table_name = 'miembro_de_familia' and column_name like 'nombre_en_familia%' order by 1",
        )
      ).rows.map((c) => c.column_name);
    try {
      expect(await columnas()).toEqual(["nombre_en_familia", "nombre_en_familia_clave"]);
      await otro.query("BEGIN");
      await otro.query(sql.reversion);
      expect(await columnas()).toEqual([]);
      expect(
        (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
      ).toBe(0);
      expect(
        (
          await otro.query(
            "select 1 from pg_policies where tablename = 'miembro_de_familia' and policyname = 'miembro_de_familia_app_renombrar'",
          )
        ).rowCount,
      ).toBe(0);
      await otro.query(sql.reversion);
      await otro.query(sql.migracion);
      expect(await columnas()).toEqual(["nombre_en_familia", "nombre_en_familia_clave"]);
      await expect(otro.query(sql.migracion)).rejects.toThrow();
    } finally {
      await otro.query("ROLLBACK");
      await otro.end();
      await limpia.destruir();
    }
  });
});
