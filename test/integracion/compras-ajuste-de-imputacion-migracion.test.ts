import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "./compras-apoyo";
import { gastoDeBase } from "./compras-gastos-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, crearMundo, intentoDelDueno, sinConfirmar, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES, baseConMigraciones } from "./marcas-apoyo";
import { numeroUnico } from "./unicos";

/**
 * Migración 0132 (Compras GS-3): el ajuste de imputación de un gasto. Contra una base real, con SQL directo del dueño (los disparadores y las restricciones valen aun para él): los porcentajes de un ajuste suman EXACTO
 * 100,00 y un ajuste sin filas no se confirma; es de un GASTO no anulado y lleva el número siguiente; «sin sucursal» y las sucursales no se repiten y son de la empresa; la clave de idempotencia es única; es de SOLO
 * INSERCIÓN (ni UPDATE, ni DELETE, ni TRUNCATE) y el rol de la aplicación solo lee y agrega; la reversión frena con ajustes, y sin ellos se puede repetir y deja la base como antes.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0132_ajuste_de_imputacion_de_gastos.sql";
const REVERSION = () =>
  readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones", "0132_revertir_ajuste_de_imputacion_de_gastos.sql"),
    "utf8",
  );

describe.skipIf(base === null)("0132: ajuste de imputación de gastos", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let norte: string;
  let proveedor: string;

  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    proveedor = await proveedorDeBase(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  type Fila = Readonly<{ sucursal: string | null; porcentaje: string }>;

  /** Un ajuste con sus filas en UNA transacción; lanza lo que rechace la base (al insertar o al confirmar). */
  const ajustar = async (
    gasto: string,
    filas: readonly Fila[],
    opciones: { numero?: number; clave?: string; motivo?: string; empresa?: string } = {},
  ): Promise<void> => {
    const numero = opciones.numero ?? 1;
    await dueno.query("begin");
    try {
      await dueno.query(
        `insert into ajuste_de_imputacion (empresa_id, comprobante_id, numero, motivo, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          opciones.empresa ?? m.empresa,
          gasto,
          numero,
          opciones.motivo ?? "El medidor es compartido",
          opciones.clave ?? claveDeCompra(),
          huellaAlAzar(),
          m.persona,
        ],
      );
      let n = 1;
      for (const f of filas) {
        await dueno.query(
          `insert into imputacion_de_ajuste (empresa_id, comprobante_id, ajuste_numero, numero, sucursal_id, porcentaje) values ($1, $2, $3, $4, $5, $6)`,
          [opciones.empresa ?? m.empresa, gasto, numero, n++, f.sucursal, f.porcentaje],
        );
      }
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
  };
  const sesenta = (): Fila[] => [
    { sucursal: m.sucursal, porcentaje: "60.00" },
    { sucursal: norte, porcentaje: "40.00" },
  ];
  const contar = async (gasto: string) =>
    (
      await dueno.query<{ n: number }>(
        "select count(*)::int as n from ajuste_de_imputacion where comprobante_id = $1",
        [gasto],
      )
    ).rows[0]?.n;

  it("un ajuste con porcentajes que suman 100,00 se guarda, y el gasto y su imputación original quedan como estaban", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await ajustar(gasto, sesenta());
    expect(await contar(gasto)).toBe(1);
    const original = await dueno.query<{ porcentaje: string }>(
      "select porcentaje::text from imputacion_de_comprobante where comprobante_id = $1",
      [gasto],
    );
    expect(original.rows).toEqual([{ porcentaje: "100.00" }]);
    // Un segundo ajuste lleva el número siguiente.
    await ajustar(gasto, [{ sucursal: norte, porcentaje: "100" }], { numero: 2 });
    expect(await contar(gasto)).toBe(2);
  });

  it("los porcentajes que no suman exacto 100,00 no se confirman, y un ajuste sin ninguna fila tampoco; no queda nada de más", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    for (const filas of [
      [
        { sucursal: m.sucursal, porcentaje: "60" },
        { sucursal: norte, porcentaje: "39.99" },
      ],
      [
        { sucursal: m.sucursal, porcentaje: "60" },
        { sucursal: norte, porcentaje: "40.01" },
      ],
      [{ sucursal: m.sucursal, porcentaje: "99" }],
    ] as readonly (readonly Fila[])[]) {
      await expect(ajustar(gasto, filas)).rejects.toMatchObject({
        constraint: "ajuste_de_imputacion_no_suma_cien",
      });
    }
    await expect(ajustar(gasto, [])).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_no_suma_cien",
    });
    expect(await contar(gasto)).toBe(0);
  });

  it("«sin sucursal» es una fila más y no se repite; una sucursal tampoco; el porcentaje es de 0,01 a 100,00; la sucursal es de la misma empresa", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await ajustar(gasto, [
      { sucursal: null, porcentaje: "30" },
      { sucursal: m.sucursal, porcentaje: "70" },
    ]);
    const otroGasto = await gastoDeBase(dueno, m, proveedor);
    await expect(
      ajustar(otroGasto, [
        { sucursal: null, porcentaje: "50" },
        { sucursal: null, porcentaje: "50" },
      ]),
    ).rejects.toMatchObject({ constraint: "imputacion_de_ajuste_sucursal_uk" });
    await expect(
      ajustar(otroGasto, [
        { sucursal: norte, porcentaje: "50" },
        { sucursal: norte, porcentaje: "50" },
      ]),
    ).rejects.toMatchObject({ constraint: "imputacion_de_ajuste_sucursal_uk" });
    for (const p of ["0", "-1", "100.01"]) {
      await expect(
        ajustar(otroGasto, [{ sucursal: norte, porcentaje: p }]),
        p,
      ).rejects.toMatchObject({ constraint: "imputacion_de_ajuste_porcentaje_ck" });
    }
    const ajena = (
      await dueno.query<{ id: string }>("select id from sucursal where empresa_id = $1 limit 1", [
        otra.empresa,
      ])
    ).rows[0]?.id as string;
    await expect(
      ajustar(otroGasto, [{ sucursal: ajena, porcentaje: "100" }]),
    ).rejects.toMatchObject({ constraint: "imputacion_de_ajuste_sucursal_fkey" });
    expect(await contar(otroGasto)).toBe(0);
  });

  it("el ajuste es de un gasto que existe y es de la empresa; lleva el número siguiente sin saltos; la clave de idempotencia es única", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await expect(ajustar(gasto, sesenta(), { numero: 2 })).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_numero_salteado",
    });
    await expect(ajustar(gasto, sesenta(), { numero: 0 })).rejects.toMatchObject({
      code: "23514",
    });
    await expect(ajustar(randomUUID(), sesenta())).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_comprobante_fkey",
    });
    // Un gasto de otra empresa no se ajusta con la empresa propia.
    const ajeno = await gastoDeBase(dueno, otra, await proveedorDeBase(dueno, otra));
    await expect(ajustar(ajeno, sesenta())).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_comprobante_fkey",
    });
    const repetida = claveDeCompra();
    await ajustar(gasto, sesenta(), { clave: repetida });
    await expect(ajustar(gasto, sesenta(), { numero: 2, clave: repetida })).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_clave_uk",
    });
    expect(await contar(gasto)).toBe(1);
  });

  it("un gasto anulado no se ajusta", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await dueno.query(
      "update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'Se cargó mal' where id = $1",
      [gasto, m.persona],
    );
    await expect(ajustar(gasto, sesenta())).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_de_gasto_anulado",
    });
    expect(await contar(gasto)).toBe(0);
  });

  it("solo un gasto tiene ajustes: una mercadería de siempre no", async () => {
    const id = randomUUID();
    await dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
         iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Proveedor Sur', 'CON_COMPROBANTE', $5, $6, $7)`,
      [
        id,
        m.empresa,
        proveedor,
        numeroUnico(),
        claveDeCompra(),
        huellaAlAzar(),
        m.persona,
      ],
    );
    await expect(ajustar(id, sesenta())).rejects.toMatchObject({
      constraint: "ajuste_de_imputacion_solo_de_gasto",
    });
  });

  it("es de SOLO INSERCIÓN: ni UPDATE, ni DELETE, ni TRUNCATE, ni siquiera para el dueño; las filas de imputación tampoco", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await ajustar(gasto, sesenta());
    await sinConfirmar(dueno, async () => {
      for (const t of [
        "update ajuste_de_imputacion set motivo = 'otro' where comprobante_id = $1",
        "delete from ajuste_de_imputacion where comprobante_id = $1",
        "update imputacion_de_ajuste set porcentaje = 50 where comprobante_id = $1",
        "delete from imputacion_de_ajuste where comprobante_id = $1",
      ]) {
        const r = await intentoDelDueno(dueno, t, [gasto]);
        expect(r.ok, t).toBe(false);
      }
      for (const t of ["ajuste_de_imputacion", "imputacion_de_ajuste"]) {
        const r = await intentoDelDueno(dueno, `truncate ${t}`);
        expect(r.ok, t).toBe(false);
      }
    });
    expect(await contar(gasto)).toBe(1);
  });

  it("el rol de la aplicación lee y agrega (por columna) y nada más; las dos tablas tienen RLS por empresa", async () => {
    const privilegios = await dueno.query<{ tabla: string; p: string }>(
      `select table_name as tabla, privilege_type as p from information_schema.role_table_grants
       where grantee = 'pedernal_app' and table_name in ('ajuste_de_imputacion', 'imputacion_de_ajuste') order by 1, 2`,
    );
    expect(privilegios.rows).toEqual([
      { tabla: "ajuste_de_imputacion", p: "SELECT" },
      { tabla: "imputacion_de_ajuste", p: "SELECT" },
    ]);
    const columnas = await dueno.query<{ tabla: string; c: string }>(
      `select table_name as tabla, column_name as c from information_schema.column_privileges
       where grantee = 'pedernal_app' and table_name in ('ajuste_de_imputacion', 'imputacion_de_ajuste') and privilege_type in ('UPDATE', 'DELETE')`,
    );
    expect(columnas.rows).toEqual([]);
    for (const [tabla, columna] of [
      ["ajuste_de_imputacion", "registrado_en"],
      ["imputacion_de_ajuste", "registrado_en"],
    ] as const) {
      const r = await dueno.query<{ p: boolean }>(
        `select exists (select 1 from information_schema.columns where table_name = $1 and column_name = $2) and has_column_privilege('pedernal_app', $1, $2, 'INSERT') as p`,
        [tabla, columna],
      );
      expect(r.rows[0]?.p).toBe(false);
    }
    const rls = await dueno.query<{ relname: string; rls: boolean; forzada: boolean }>(
      `select relname, relrowsecurity as rls, relforcerowsecurity as forzada from pg_class where relname in ('ajuste_de_imputacion', 'imputacion_de_ajuste') order by 1`,
    );
    expect(rls.rows).toEqual([
      { relname: "ajuste_de_imputacion", rls: true, forzada: true },
      { relname: "imputacion_de_ajuste", rls: true, forzada: true },
    ]);
  });

  it("necesita 0129 (sin ella se NIEGA con un mensaje claro) y no pisa tablas que alguien creó a mano", async () => {
    const sql = await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8");
    const previas = (await readdir(CARPETA_DE_MIGRACIONES))
      .filter((n) => /^\d{4}_[a-z0-9_]+\.sql$/.test(n) && n < "0129_")
      .sort();
    const sin = await baseConMigraciones(b(), previas);
    try {
      await expect(sin.cliente.query(sql)).rejects.toThrow(/necesita 0129/);
    } finally {
      await sin.cerrar();
    }
    await sinConfirmar(dueno, async () => {
      const r = await intentoDelDueno(dueno, sql);
      expect(r.ok ? "" : r.codigo).toBe("55000");
      expect(r.ok ? "" : r.mensaje).toMatch(/ya existen/);
    });
  });

  it("la reversión frena si hay ajustes (sin borrar nada) y sin ellos borra las tablas, se puede repetir y deja la fila del registro libre", async () => {
    const reversion = await REVERSION();
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await ajustar(gasto, sesenta());
    await sinConfirmar(dueno, async () => {
      const frena = await intentoDelDueno(dueno, reversion);
      expect(frena.ok ? "" : frena.codigo).toBe("55000");
    });
    expect(await contar(gasto)).toBe(1);

    const limpia = await crearBaseAparte(b());
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      await c.query("begin");
      try {
        acepta(await intentoDelDueno(c, reversion));
        acepta(await intentoDelDueno(c, reversion));
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      const quedan = await c.query(
        "select 1 from pg_class where relname in ('ajuste_de_imputacion', 'imputacion_de_ajuste')",
      );
      expect(quedan.rowCount).toBe(0);
      expect((await c.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount).toBe(
        0,
      );
      // …y se puede volver a aplicar.
      await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8"));
      expect(
        (await c.query("select 1 from pg_class where relname = 'ajuste_de_imputacion'")).rowCount,
      ).toBe(1);
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});
