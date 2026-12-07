import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Kysely, PostgresDialect, sql, type KyselyPlugin } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { crearLecturaPublicaDePortales } from "../../src/modulos/portal/publico";
import { valorDe } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import {
  empresaConPortal,
  hostDeLaMarca,
  montarPortal,
  nuevoId,
  type Montaje,
} from "./portal-apoyo";
import { deLaEmpresa } from "../utilidades/alcance-del-host";

/**
 * La RAÍZ de un host de carta como portal (0122) con el rol `pedernal_publico` VERDADERO: el único portal que se sirve en el host (la marca o, si es dedicado, la empresa) y las políticas
 * `*_publico_de_host` que lo hacen posible sin abrir nada de más (aislamiento entre marcas, cerradas sin variable, solo lectura). Base propia y limpia: los portales se van sumando en orden.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const OTRA_MARCA = "00000000-0000-4000-8000-0000000000b9";

describe.skipIf(base === null)("la raíz del host como portal (0122)", () => {
  let c: Montaje;
  beforeAll(async () => {
    c = await montarPortal(base as BaseDePruebas);
  });
  afterAll(async () => {
    await c.cerrar();
  });

  const conPortal = async () => {
    const m = await empresaConPortal(c);
    const g = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        id: nuevoId(),
        variante: "A",
        logoVisible: true,
        tarjetas: [{ sucursalId: m.e.sucursal, orden: 0, visible: true }],
      }),
    );
    return { ...m, codigo: g.codigo };
  };

  /** Lee como el rol público con las variables de host que fija el lector (o con las que se le pasen). */
  async function comoPublicoDelHost<T extends Record<string, unknown>>(
    variables: Readonly<Record<string, string>>,
    consulta: string,
  ): Promise<T[]> {
    const cliente = new pg.Client({ connectionString: c.propia.base.publico });
    await cliente.connect();
    try {
      await cliente.query("begin");
      for (const [clave, valor] of Object.entries(variables))
        await cliente.query("select set_config($1, $2, true)", [clave, valor]);
      const { rows } = await cliente.query<T>(consulta);
      await cliente.query("commit");
      return rows;
    } finally {
      await cliente.end();
    }
  }

  it("sin ningún portal, o con UNO que no se sirve todavía: la raíz no resuelve a nada", async () => {
    expect(await c.portalPublico.codigoDeLaRaiz(hostDeLaMarca())).toBeNull();
  });

  it("con UN portal: la raíz del host de la marca es ese portal; con DOS es ambigua (null); un host dedicado a una empresa resuelve el de ELLA aunque haya más en la marca", async () => {
    const a = await conPortal();
    expect(await c.portalPublico.codigoDeLaRaiz(hostDeLaMarca())).toBe(a.codigo);
    const b = await conPortal();
    // Dos empresas con portal servible en la misma marca: no hay raíz (404 como siempre), y no se dice cuántos hay.
    expect(await c.portalPublico.codigoDeLaRaiz(hostDeLaMarca())).toBeNull();
    const marcaId = hostDeLaMarca().marcaId;
    expect(await c.portalPublico.codigoDeLaRaiz(deLaEmpresa(marcaId, a.e.empresa))).toBe(a.codigo);
    expect(await c.portalPublico.codigoDeLaRaiz(deLaEmpresa(marcaId, b.e.empresa))).toBe(b.codigo);
    // Un host dedicado a una empresa que NO tiene portal no toma el de otra.
    expect(
      await c.portalPublico.codigoDeLaRaiz(
        deLaEmpresa(marcaId, "00000000-0000-4000-8000-0000000000e1"),
      ),
    ).toBeNull();
  });

  it("otra marca no ve ni cuenta los portales de esta: su raíz es null, aunque esta marca tenga uno", async () => {
    expect(
      await c.portalPublico.codigoDeLaRaiz({ marcaId: OTRA_MARCA, duenio: { tipo: "MARCA" } }),
    ).toBeNull();
  });

  it("las políticas: cada paso de la cadena ve solo lo que parte de la marca; sin variable no se ve nada; no se escribe", async () => {
    const marcaId = hostDeLaMarca().marcaId;
    const ids = async (variables: Record<string, string>, tabla: string) =>
      (await comoPublicoDelHost<{ id: string }>(variables, `select id from ${tabla}`)).map(
        (f) => f.id,
      );
    // Sin variables, o vacías, o de otra marca: nada de las tres tablas.
    for (const variables of [
      {},
      { "app.marca_del_host": "" },
      { "app.marca_del_host": OTRA_MARCA },
    ]) {
      expect(await ids(variables, "tenant"), JSON.stringify(variables)).toEqual([]);
      expect(await ids(variables, "empresa")).toEqual([]);
      expect(await comoPublicoDelHost(variables, "select codigo from portal_de_empresa")).toEqual(
        [],
      );
    }
    // Con la marca, los tenants de ESA marca; con sus tenants, sus empresas; con sus empresas, sus portales.
    const tenants = await ids({ "app.marca_del_host": marcaId }, "tenant");
    expect(tenants.length).toBeGreaterThanOrEqual(2);
    const empresas = await ids({ "app.tenants_del_host": tenants.join(",") }, "empresa");
    expect(empresas.length).toBeGreaterThanOrEqual(2);
    const portales = await comoPublicoDelHost<{ codigo: string }>(
      { "app.empresas_del_host": empresas.join(",") },
      "select codigo from portal_de_empresa",
    );
    expect(portales.length).toBe(empresas.length);
    // La empresa del host restringe a UNA aunque el tenant liste varias; una empresa ajena al listado no se ve.
    expect(
      await ids(
        { "app.tenants_del_host": tenants.join(","), "app.empresa_del_host": empresas[0] ?? "" },
        "empresa",
      ),
    ).toEqual([empresas[0]]);
    expect(
      await ids(
        {
          "app.tenants_del_host": tenants.join(","),
          "app.empresa_del_host": "00000000-0000-4000-8000-0000000000e1",
        },
        "empresa",
      ),
    ).toEqual([]);
    // El rol público no puede escribir nada en ninguna de las tres tablas.
    for (const sentencia of [
      "update portal_de_empresa set titulo = 'x'",
      "delete from portal_de_empresa",
      "update tenant set estado = estado",
      "update empresa set estado = estado",
    ]) {
      await expect(
        comoPublicoDelHost({ "app.marca_del_host": marcaId }, sentencia),
        sentencia,
      ).rejects.toMatchObject({ code: "42501" });
    }
  });

  it("la lectura por CÓDIGO sigue igual con y sin las variables de host, con las dos juntas no hay recursión de políticas, y la basura (no uuid) no ve nada ni da error", async () => {
    const m = await conPortal();
    const marcaId = hostDeLaMarca().marcaId;
    // Con el código (como el lector) y con las variables de host a la vez: tenant, empresa y portal se leen sin «infinite recursion».
    const ambas = {
      "app.codigo_de_portal": m.codigo,
      "app.marca_del_host": marcaId,
      "app.empresa_del_host": m.e.empresa,
    };
    for (const tabla of ["portal_de_empresa", "empresa", "tenant"]) {
      await expect(
        comoPublicoDelHost(ambas, `select 1 from ${tabla}`),
        tabla,
      ).resolves.toBeDefined();
      await expect(
        comoPublicoDelHost({ "app.codigo_de_portal": m.codigo }, `select 1 from ${tabla}`),
        tabla,
      ).resolves.toBeDefined();
    }
    // La lectura por código es la misma con y sin variables de host.
    const sinHost = await c.portalPublico.porCodigo(hostDeLaMarca(), m.codigo);
    expect(sinHost).not.toBeNull();
    expect(await c.portalPublico.porCodigo(hostDeLaMarca(), m.codigo)).toEqual(sinHost);
    // La basura en cualquiera de las cuatro variables: cero filas y ningún error (se compara como texto, no se castea a uuid).
    for (const clave of [
      "app.marca_del_host",
      "app.tenants_del_host",
      "app.empresas_del_host",
      "app.empresa_del_host",
    ]) {
      for (const tabla of ["portal_de_empresa", "empresa", "tenant"]) {
        expect(
          await comoPublicoDelHost({ [clave]: "no-es-un-uuid,';--" }, `select 1 from ${tabla}`),
          `${clave} ${tabla}`,
        ).toEqual([]);
      }
    }
  });

  it("las variables viven solo en la transacción: en una conexión REUSADA la lectura siguiente, sin variables, no ve nada; y si el encadenado falla a la mitad, el `finally` las deja vacías", async () => {
    const marcaId = hostDeLaMarca().marcaId;
    const cliente = new pg.Client({ connectionString: c.propia.base.publico });
    await cliente.connect();
    try {
      await cliente.query("begin");
      await cliente.query("select set_config('app.marca_del_host', $1, true)", [marcaId]);
      expect((await cliente.query("select id from tenant")).rowCount).toBeGreaterThan(0);
      await cliente.query("commit");
      // La misma conexión, otra transacción, sin variables: nada.
      await cliente.query("begin");
      expect((await cliente.query("select id from tenant")).rowCount).toBe(0);
      const variable = await cliente.query<{ v: string }>(
        "select current_setting('app.marca_del_host', true) as v",
      );
      expect(variable.rows[0]?.v).toBe("");
      await cliente.query("commit");
      // Incluso tras un error a mitad de transacción (rollback): la variable no sobrevive.
      await cliente.query("begin");
      await cliente.query("select set_config('app.marca_del_host', $1, true)", [marcaId]);
      await expect(cliente.query("select 1/0")).rejects.toBeDefined();
      await cliente.query("rollback");
      await cliente.query("begin");
      expect((await cliente.query("select id from tenant")).rowCount).toBe(0);
      await cliente.query("commit");
    } finally {
      await cliente.end();
    }

    // El lector con una excepción inyectada en el paso de las empresas: el `finally` deja las cuatro variables vacías aunque la transacción siga viva.
    const falla: KyselyPlugin = {
      transformQuery: (args) => {
        if (JSON.stringify(args.node).includes('"empresa"')) throw new Error("falla inyectada");
        return args.node;
      },
      transformResult: (args) => Promise.resolve(args.result),
    };
    const db = new Kysely<object>({
      dialect: new PostgresDialect({
        pool: new pg.Pool({ connectionString: c.propia.base.publico, max: 1 }),
      }),
      plugins: [falla],
    });
    try {
      const lectura = crearLecturaPublicaDePortales(db);
      const variables = await db.transaction().execute(async (trx) => {
        const dentro = crearLecturaPublicaDePortales(trx as never);
        await expect(dentro.codigosDelHost({ marcaId, empresaId: null }, 5)).rejects.toThrow(
          "falla inyectada",
        );
        const { rows } = await sql<{ clave: string; valor: string }>`
          select 'marca' as clave, current_setting('app.marca_del_host', true) as valor
          union all select 'tenants', current_setting('app.tenants_del_host', true)
          union all select 'empresas', current_setting('app.empresas_del_host', true)
          union all select 'empresa', current_setting('app.empresa_del_host', true)`.execute(trx);
        return rows.map((f) => f.valor);
      });
      expect(variables).toEqual(["", "", "", ""]);
      expect(lectura).toBeDefined();
    } finally {
      await db.destroy();
    }
  });

  it("la reversión quita las tres políticas sin tocar datos, es repetible, la raíz queda cerrada (null) y volver a aplicar la migración la recrea", async () => {
    const carpeta = join(import.meta.dirname, "../../migraciones");
    const reversion = await readFile(
      join(carpeta, "reversiones/0122_revertir_portal_de_la_raiz_del_host.sql"),
      "utf8",
    );
    const antes = await c.contar("select count(*) as n from portal_de_empresa");
    const politicas = async () =>
      c.contar("select count(*) as n from pg_policies where policyname like '%publico_de_host'");
    expect(await politicas()).toBe(3);
    for (let vez = 0; vez < 2; vez++) {
      await c.dueno.query("begin");
      await c.dueno.query(reversion);
      await c.dueno.query("commit");
    }
    expect(await politicas()).toBe(0);
    expect(await c.contar("select count(*) as n from portal_de_empresa")).toBe(antes);
    expect(await c.portalPublico.codigoDeLaRaiz(hostDeLaMarca())).toBeNull();
    const otra = await aplicarMigraciones(c.propia.base.dueno, carpeta, {
      permitirRetrasadas: true,
    });
    expect(otra.aplicadas).toEqual(["0122_portal_de_la_raiz_del_host.sql"]);
    expect(await politicas()).toBe(3);
  });
});
