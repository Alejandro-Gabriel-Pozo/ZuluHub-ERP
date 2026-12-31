import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { BaseDePruebas } from "./global";
import { productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { revertirElRenombre, sqlDeLaReversionDelRenombre } from "./renombre-de-vidriera-apoyo";

/**
 * 0212 (la tabla `conjunto_en_la_vidriera`, «Sale en la carta» de una promoción) contra una base real. Lo que esta prueba fija: solo un combo entra (el resto, 23514), la identidad de la fila no
 * cambia y la versión sube sola, nada se borra ni se vacía (ni para el dueño de la base), la aplicación escribe SOLO sus columnas y SOLO en su empresa (una sección, un local o un combo de otra
 * empresa no se pueden usar), y la reversión FRENA con filas, sin ellas deshace todo, se repite con aviso y se vuelve a aplicar. Lo que el rol público ve lo fija
 * `conjunto-en-la-carta-publico.test.ts`. Previene: poner en la carta algo que no es una promoción, perder lo que el dueño decidió sobre su carta y una promoción de otra empresa en la carta.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });
const NOMBRE = "0212_conjunto_en_la_carta.sql";
const REVERSION = "reversiones/0212_revertir_conjunto_en_la_carta.sql";

describe.skipIf(base === null)("migración 0212: sale en la carta — la tabla y su reversión", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let empresa: string;
  let otraEmpresa: string;
  let sucursal: string;
  let seccion: string;
  let sql: { migracion: string; reversion: string };

  let persona: string;
  const comoApp = (e: string) =>
    SesionDePrueba.abrir(propia.base, "pedernal_app", comoEmpresa(e as never, persona as never));
  /** Corre una sentencia como la aplicación de esa empresa; devuelve cuántas filas tocó o el error (`codigo:restriccion`). */
  const intentar = async (texto: string, p: unknown[] = []): Promise<number | string> => {
    const s = await comoApp(empresa);
    try {
      const r = await s.intentar(texto, p);
      if (!r.ok) return `${r.codigo}:${r.restriccion ?? ""}`;
      await s.confirmar();
      return r.filas;
    } finally {
      await s.cerrar();
    }
  };
  const corrida = async (cliente: pg.Client, texto: string): Promise<void> => {
    await cliente.query("BEGIN");
    try {
      await cliente.query(texto);
      await cliente.query("COMMIT");
    } catch (e) {
      await cliente.query("ROLLBACK");
      throw e;
    }
  };
  const combo = async (e: string, nombre: string): Promise<string> =>
    productoDeBase(dueno, e, { nombre, clase: "CONJUNTO" });
  const alta = (
    producto: string,
    seccionId = seccion,
    sucursalId = sucursal,
    persona = "persona",
  ) => ({
    texto: `insert into conjunto_en_la_vidriera (empresa_id, sucursal_id, producto_id, seccion_de_vidriera_id, sale, actualizado_por, actualizado_en)
            values ($1, $2, $3, $4, true, ${persona === "persona" ? "(select app_persona_id())" : "$5"}, now())`,
    parametros:
      persona === "persona"
        ? [empresa, sucursalId, producto, seccionId]
        : [empresa, sucursalId, producto, seccionId, persona],
  });
  const filas = async (producto: string) =>
    (
      await dueno.query<{ sale: boolean; version: number }>(
        "select sale, version from conjunto_en_la_vidriera where producto_id = $1",
        [producto],
      )
    ).rows;

  beforeAll(async () => {
    propia = await crearBaseAparte(base as BaseDePruebas);
    entorno = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    empresa = (await crearEmpresaActiva(entorno)).empresa;
    // El alta lleva la persona del contexto (`actualizado_por` es obligatoria): se crea una de prueba.
    persona = (
      await dueno.query<{ id: string }>("insert into persona (email) values ($1) returning id", [
        `conjunto-0212-${String(Date.now())}@prueba.test`,
      ])
    ).rows[0]?.id as string;
    otraEmpresa = (await crearEmpresaActiva(entorno)).empresa;
    sucursal = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        empresa,
      ])
    ).rows[0]?.id as string;
    seccion = (
      await dueno.query<{ id: string }>(
        "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, 'Promociones', 'promociones', 0) returning id",
        [empresa],
      )
    ).rows[0]?.id as string;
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

  it("solo un combo entra: un producto común se rechaza (23514) y la aplicación escribe su fila con su persona", async () => {
    const comun = await productoDeBase(dueno, empresa, { nombre: "Milanesa" });
    const a = alta(comun);
    expect(await intentar(a.texto, a.parametros)).toMatch(
      /^23514:conjunto_en_la_vidriera_solo_combos/,
    );
    const c = await combo(empresa, "Combo uno");
    const b = alta(c);
    expect(await intentar(b.texto, b.parametros)).toBe(1);
    expect(await filas(c)).toEqual([{ sale: true, version: 1 }]);
  });

  it("la fila es única por (empresa, local, combo) y la identidad no cambia; cada cambio sube la versión sola", async () => {
    const c = await combo(empresa, "Combo dos");
    const b = alta(c);
    expect(await intentar(b.texto, b.parametros)).toBe(1);
    expect(await intentar(b.texto, b.parametros)).toMatch(/^23505:conjunto_en_la_vidriera_pkey/);
    expect(
      await intentar(
        "update conjunto_en_la_vidriera set sale = false, actualizado_por = (select app_persona_id()), actualizado_en = now() where producto_id = $1",
        [c],
      ),
    ).toBe(1);
    expect(await filas(c)).toEqual([{ sale: false, version: 2 }]);
    // Ni el dueño de la base puede mover la identidad.
    await expect(
      dueno.query("update conjunto_en_la_vidriera set sucursal_id = $2 where producto_id = $1", [
        c,
        (
          await dueno.query<{ id: string }>(
            "insert into sucursal (empresa_id, nombre) values ($1, 'Otro local') returning id",
            [empresa],
          )
        ).rows[0]?.id,
      ]),
    ).rejects.toThrow(/no cambian/);
  });

  it("nada se borra ni se vacía, ni para el dueño de la base", async () => {
    const c = await combo(empresa, "Combo tres");
    const b = alta(c);
    expect(await intentar(b.texto, b.parametros)).toBe(1);
    await expect(
      dueno.query("delete from conjunto_en_la_vidriera where producto_id = $1", [c]),
    ).rejects.toThrow();
    await expect(dueno.query("truncate conjunto_en_la_vidriera")).rejects.toThrow();
    expect(await filas(c)).toHaveLength(1);
    expect(await intentar("delete from conjunto_en_la_vidriera", [])).toMatch(/^42501/);
  });

  it("aislamiento: la aplicación de una empresa no usa el combo, la sección ni el local de otra, ni ve sus filas", async () => {
    const ajeno = await combo(otraEmpresa, "Combo ajeno");
    const a = alta(ajeno);
    expect(await intentar(a.texto, a.parametros)).toMatch(/^23503|^42501|^23514/);
    const propio = await combo(empresa, "Combo propio");
    const seccionAjena = (
      await dueno.query<{ id: string }>(
        "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, 'Ajena', 'ajena', 0) returning id",
        [otraEmpresa],
      )
    ).rows[0]?.id as string;
    const b = alta(propio, seccionAjena);
    expect(await intentar(b.texto, b.parametros)).toMatch(
      /^23503:conjunto_en_la_vidriera_seccion_fkey/,
    );
    const sucursalAjena = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        otraEmpresa,
      ])
    ).rows[0]?.id as string;
    const c = alta(propio, seccion, sucursalAjena);
    expect(await intentar(c.texto, c.parametros)).toMatch(
      /^23503:conjunto_en_la_vidriera_sucursal_fkey/,
    );
    await dueno.query(
      `insert into conjunto_en_la_vidriera (empresa_id, sucursal_id, producto_id, seccion_de_vidriera_id, sale, actualizado_por, actualizado_en)
       select $1, $2, $3, $4, true, $5, now()`,
      [
        otraEmpresa,
        sucursalAjena,
        ajeno,
        (
          await dueno.query<{ id: string }>(
            "insert into seccion_de_vidriera (empresa_id, nombre, nombre_clave, orden) values ($1, 'Otra', 'otra', 1) returning id",
            [otraEmpresa],
          )
        ).rows[0]?.id,
        persona,
      ],
    );
    const s = await comoApp(empresa);
    try {
      const r = await s.intentar(
        "select count(*)::int as n from conjunto_en_la_vidriera where producto_id = $1",
        [ajeno],
      );
      // La política de la aplicación no deja ver filas de otra empresa.
      expect(r.ok && r.rows[0]).toEqual({ n: 0 });
    } finally {
      await s.cerrar();
    }
  });

  it("la aplicación escribe solo sus columnas: no puede cambiar la identidad ni la versión", async () => {
    const r = await dueno.query<{ columna: string; u: boolean }>(
      `select c.column_name as columna, has_column_privilege('pedernal_app', 'public.conjunto_en_la_vidriera', c.column_name, 'UPDATE') as u
         from information_schema.columns c where c.table_name = 'conjunto_en_la_vidriera' order by c.column_name`,
    );
    expect(r.rows.filter((f) => f.u).map((f) => f.columna)).toEqual([
      "actualizado_en",
      "actualizado_por",
      "sale",
      "seccion_de_vidriera_id",
    ]);
  });

  it("la reversión FRENA si hay promociones con decisión de carta y no cambia nada", async () => {
    await expect(
      corrida(dueno, (await sqlDeLaReversionDelRenombre()) + sql.reversion),
    ).rejects.toThrow(/promociones con su decisión de carta: no se revierte/);
    expect(
      (
        await dueno.query(
          "select 1 from information_schema.tables where table_name = 'conjunto_en_la_vidriera'",
        )
      ).rowCount,
    ).toBe(1);
  });

  it("sin filas la reversión deshace todo (tabla, políticas y privilegios del rol público), se repite con aviso y se vuelve a aplicar; aplicarla dos veces se frena", async () => {
    const limpia = await crearBaseAparte(base as BaseDePruebas);
    const otro = new pg.Client({ connectionString: limpia.base.dueno });
    await otro.connect();
    await revertirElRenombre(otro);
    const tabla = async () =>
      (
        await otro.query(
          "select 1 from information_schema.tables where table_name = 'conjunto_en_la_carta'",
        )
      ).rowCount;
    const politicas = async () =>
      (
        await otro.query(
          "select 1 from pg_policies where policyname in ('conjunto_publico_de_carta', 'version_de_conjunto_publico_de_carta', 'componente_de_conjunto_publico_de_carta', 'candidato_de_componente_publico_de_carta')",
        )
      ).rowCount;
    try {
      expect(await tabla()).toBe(1);
      expect(await politicas()).toBe(4);
      await corrida(otro, sql.reversion);
      expect(await tabla()).toBe(0);
      expect(await politicas()).toBe(0);
      expect(
        (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
      ).toBe(0);
      expect(
        (
          await otro.query(
            "select 1 from information_schema.column_privileges where grantee = 'pedernal_publico' and table_name = 'version_de_conjunto'",
          )
        ).rowCount,
      ).toBe(0);
      await expect(corrida(otro, sql.reversion)).rejects.toThrow(/0212 no está aplicada/);
      await corrida(otro, sql.migracion);
      expect(await tabla()).toBe(1);
      expect(await politicas()).toBe(4);
      await expect(corrida(otro, sql.migracion)).rejects.toThrow(/ya existe/);
    } finally {
      await otro.end();
      await limpia.destruir();
    }
  });
});
