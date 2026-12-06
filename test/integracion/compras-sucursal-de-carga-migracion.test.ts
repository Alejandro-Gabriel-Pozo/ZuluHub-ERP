import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comprobanteDeBase, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0147 (AUD-AISL-1 / COM-07; DEC-COM-167): la columna NULLABLE `sucursal_de_carga_id` de `comprobante_de_proveedor`. Solo agrega: no toca ni rellena ninguna fila (lo cargado antes queda en NULL), su clave obliga a una
 * sucursal de la MISMA empresa, no se repite sobre una base que ya la tiene. La REVERSIÓN FRENA si algún comprobante guardó su sucursal de carga; sin ella borra columna y clave, se puede repetir, deja libre su fila del
 * registro y la migración se vuelve a aplicar sin perder lo que había. Con SQL directo del dueño: las restricciones valen aun para él.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0147_comprobante_con_sucursal_de_carga.sql";
const leer = (...partes: string[]) => readFile(join(CARPETA_DE_MIGRACIONES, ...partes), "utf8");
const MIGRACION = () => leer(ARCHIVO);
const REVERSION = () => leer("reversiones", "0147_revertir_comprobante_con_sucursal_de_carga.sql");

describe.skipIf(base === null)("0147: sucursal de carga del comprobante de proveedor", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otro: Mundo;
  let proveedor: string;

  beforeAll(async () => {
    if (base === null) return;
    aparte = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otro = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  const correr = async (sql: string) => {
    await dueno.query("begin");
    try {
      await dueno.query(sql);
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
  };
  const columna = async () =>
    (
      await dueno.query<{ is_nullable: string }>(
        "select is_nullable from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name = 'sucursal_de_carga_id'",
      )
    ).rows[0];
  const registro = async () =>
    (await dueno.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount;
  /** Guarda la sucursal de carga de un comprobante ya insertado: el disparador de inmutabilidad se apaga solo dentro de la transacción de la prueba (en la aplicación nadie puede hacerlo). */
  const guardarSucursal = async (id: string, empresa: string, sucursal: string) => {
    await dueno.query("begin");
    try {
      await dueno.query("alter table comprobante_de_proveedor disable trigger comprobante_estado");
      await dueno.query(
        "update comprobante_de_proveedor set sucursal_de_carga_id = $3 where empresa_id = $1 and id = $2",
        [empresa, id, sucursal],
      );
      await dueno.query("alter table comprobante_de_proveedor enable trigger comprobante_estado");
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
  };

  it("la columna es nullable, la migración no rellena nada y no se repite sobre una base que ya la tiene", async () => {
    expect(await columna()).toEqual({ is_nullable: "YES" });
    const vieja = await comprobanteDeBase(dueno, m, proveedor);
    expect(
      (
        await dueno.query(
          "select sucursal_de_carga_id from comprobante_de_proveedor where id = $1",
          [vieja],
        )
      ).rows,
    ).toEqual([{ sucursal_de_carga_id: null }]);
    await expect(dueno.query(await MIGRACION())).rejects.toThrow(/ya existe/);
  });

  it("la clave obliga a una sucursal de la MISMA empresa", async () => {
    const id = await comprobanteDeBase(dueno, m, proveedor);
    await expect(guardarSucursal(id, m.empresa, otro.sucursal)).rejects.toThrow(
      /cp_sucursal_de_carga_fkey/,
    );
    await guardarSucursal(id, m.empresa, m.sucursal);
    expect(
      (
        await dueno.query(
          "select sucursal_de_carga_id from comprobante_de_proveedor where id = $1",
          [id],
        )
      ).rows,
    ).toEqual([{ sucursal_de_carga_id: m.sucursal }]);
  });

  it("la reversión FRENA con una sucursal de carga guardada y no toca nada; sin ellas borra, se puede repetir y la migración vuelve a aplicarse sin perder las facturas", async () => {
    const reversion = await REVERSION();
    const registroAntes = await registro();
    await expect(correr(reversion)).rejects.toThrow(/comprobantes con sucursal de carga guardada/);
    expect(await columna()).toEqual({ is_nullable: "YES" });
    expect(await registro()).toBe(registroAntes);

    // Una base aparte sin ninguna sucursal de carga guardada: la reversión borra la columna y su clave, y repetirla no cambia nada.
    const otra = await crearBaseAparte(base as NonNullable<typeof base>);
    const limpio = new pg.Client({ connectionString: otra.base.dueno });
    await limpio.connect();
    try {
      const mundo = await crearMundo(limpio);
      const prov = await proveedorDeBase(limpio, mundo);
      const id = await comprobanteDeBase(limpio, mundo, prov);
      const correrEn = async (sql: string) => {
        await limpio.query("begin");
        try {
          await limpio.query(sql);
          await limpio.query("commit");
        } catch (error) {
          await limpio.query("rollback");
          throw error;
        }
      };
      await correrEn(reversion);
      const hay = async () =>
        (
          await limpio.query(
            "select 1 from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name = 'sucursal_de_carga_id'",
          )
        ).rowCount;
      expect(await hay()).toBe(0);
      expect(
        (await limpio.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount,
      ).toBe(0);
      await correrEn(reversion);
      expect(await hay()).toBe(0);
      await correrEn(await MIGRACION());
      expect(await hay()).toBe(1);
      // La factura de antes sigue ahí y la migración no le puso nada.
      expect(
        (
          await limpio.query(
            "select sucursal_de_carga_id from comprobante_de_proveedor where id = $1",
            [id],
          )
        ).rows,
      ).toEqual([{ sucursal_de_carga_id: null }]);
    } finally {
      await limpio.end();
      await otra.destruir();
    }
  });

  it("sin la tabla de comprobantes la migración se frena antes de tocar nada", async () => {
    await dueno.query("begin");
    await dueno.query(
      "alter table comprobante_de_proveedor drop constraint cp_sucursal_de_carga_fkey",
    );
    await dueno.query("alter table comprobante_de_proveedor drop column sucursal_de_carga_id");
    await dueno.query("alter table comprobante_de_proveedor rename to comprobante_de_proveedor_x");
    await expect(dueno.query(await MIGRACION())).rejects.toThrow(/necesita 0037/);
    await dueno.query("rollback");
    expect(await columna()).toEqual({ is_nullable: "YES" });
  });
});
