import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comprobanteDeBase, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES, huellaDeCatalogo } from "./marcas-apoyo";

/**
 * Migración 0235 (la regla de reparto de un gasto, DEC-COM-218). Previene: que agregar la marca reescriba o cambie lo ya guardado, que un valor distinto de 1 o 2 entre, que la aplicación pueda cambiarla después, y una reversión que borre la marca
 * cuando ya hay gastos con la regla nueva (se volverían a repartir con la anterior y cambiarían sus centavos).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 300_000 });

const TABLAS = ["ajuste_de_imputacion", "comprobante_de_proveedor"];

describe.skipIf(base === null)("0235: la regla de reparto de un gasto", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let c: pg.Client;
  let m: Mundo;
  let comprobante: string;
  let antes: Awaited<ReturnType<typeof huellaDeCatalogo>>;
  let filaAntes: Record<string, unknown> | undefined;

  const fila = async () =>
    (
      await c.query<Record<string, unknown>>(
        "select xmin::text as version_fisica, total_segun_factura::text as total from comprobante_de_proveedor where id = $1",
        [comprobante],
      )
    ).rows[0];
  const reversion = async (): Promise<void> => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones", "0235_revertir_regla_de_reparto.sql"),
      "utf8",
    );
    await c.query("begin");
    try {
      await c.query(sql);
      await c.query("commit");
    } catch (error) {
      await c.query("rollback");
      throw error;
    }
  };
  /** Vuelve a aplicar SOLO la 0235: el migrador no admite una retrasada respecto de las que vinieron después. */
  const aplicar = async (): Promise<void> => {
    await c.query(
      await readFile(join(CARPETA_DE_MIGRACIONES, "0235_regla_de_reparto.sql"), "utf8"),
    );
  };
  /** Pone la regla de una fila ya guardada saltando los disparadores: solo para armar el escenario de la prueba. */
  const marcar = async (valor: number): Promise<void> => {
    await c.query("alter table comprobante_de_proveedor disable trigger user");
    try {
      await c.query("update comprobante_de_proveedor set regla_de_reparto = $2 where id = $1", [
        comprobante,
        valor,
      ]);
    } finally {
      await c.query("alter table comprobante_de_proveedor enable trigger user");
    }
  };
  const columnas = async () =>
    (
      await c.query<{ x: string }>(
        `select table_name || ':' || data_type || ':' || is_nullable || ':' || column_default as x from information_schema.columns
          where table_schema = 'public' and column_name = 'regla_de_reparto' order by 1`,
      )
    ).rows.map((f) => f.x);

  beforeAll(async () => {
    if (base === null) return;
    // La base completa (con su marca y sus datos de prueba) se vuelve al momento anterior a la 0235 con la reversión.
    aparte = await crearBaseAparte(base);
    c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    await reversion();
    m = await crearMundo(c);
    comprobante = await comprobanteDeBase(c, m, await proveedorDeBase(c, m));
    antes = await huellaDeCatalogo(c);
    filaAntes = await fila();
    await aplicar();
  });
  afterAll(async () => {
    if (base === null) return;
    await c.end();
    await aparte.destruir();
  });

  it("agrega la columna con 1 por omisión y no reescribe ni cambia lo ya guardado", async () => {
    expect(await columnas()).toEqual(TABLAS.map((t) => `${t}:smallint:NO:1`));
    expect(await fila()).toEqual(filaAntes);
    const { rows } = await c.query(
      "select regla_de_reparto from comprobante_de_proveedor where id = $1",
      [comprobante],
    );
    expect(rows).toEqual([{ regla_de_reparto: 1 }]);
  });

  it("solo admite 1 o 2, y la aplicación puede darla al registrar pero no cambiarla", async () => {
    for (const valor of [0, 3]) {
      await expect(marcar(valor)).rejects.toMatchObject({
        code: "23514",
        constraint: "cp_regla_de_reparto_ck",
      });
    }
    const { rows } = await c.query<{ x: string }>(
      `select table_name || ':' || privilege_type as x from information_schema.column_privileges
        where grantee = 'pedernal_app' and column_name = 'regla_de_reparto' and privilege_type <> 'SELECT' order by 1`,
    );
    expect(rows.map((f) => f.x)).toEqual(TABLAS.map((t) => `${t}:INSERT`));
  });

  it("la reversión FRENA con un gasto en la regla nueva y no cambia nada", async () => {
    await marcar(2);
    try {
      await expect(reversion()).rejects.toMatchObject({ code: "55000" });
      expect(await columnas()).toHaveLength(2);
    } finally {
      await marcar(1);
    }
  });

  it("sin gastos en la regla nueva revierte al catálogo de antes, repetirla avisa y se puede volver a aplicar", async () => {
    await reversion();
    expect(await huellaDeCatalogo(c)).toEqual(antes);
    await expect(reversion()).rejects.toMatchObject({ code: "55000" });
    await aplicar();
    expect(await columnas()).toHaveLength(2);
  });
});
