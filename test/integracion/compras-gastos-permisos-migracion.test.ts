import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import { proveedorDeBase } from "./compras-apoyo";
import { gastoDeBase } from "./compras-gastos-apoyo";
import { acepta, crearMundo, intentoDelDueno, sinConfirmar } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES, baseConMigraciones } from "./marcas-apoyo";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";

/**
 * 0130: abre la ESCRITURA de lo que 0129 dejó cerrado (naturaleza y período del comprobante, rubro del renglón e imputación por sucursal) para registrar un gasto (Compras, GS-2).
 * Se prueba, con una base real: (1) ANTES de 0130 el rol de la aplicación NO puede escribir nada de eso y DESPUÉS sí, columna por columna y nada más (la imputación sigue sin UPDATE ni DELETE);
 * (2) 0130 necesita 0129; (3) la reversión frena si hay gastos y, sin datos, quita los permisos y se puede repetir.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0130_gastos_permisos_de_escritura.sql";
const REVERSION = () =>
  readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones", "0130_revertir_gastos_permisos_de_escritura.sql"),
    "utf8",
  );

const COLUMNAS_QUE_ABRE: readonly (readonly [string, string])[] = [
  ["comprobante_de_proveedor", "naturaleza"],
  ["comprobante_de_proveedor", "periodo"],
  ["linea_de_comprobante", "concepto_id"],
  ["imputacion_de_comprobante", "empresa_id"],
  ["imputacion_de_comprobante", "comprobante_id"],
  ["imputacion_de_comprobante", "numero"],
  ["imputacion_de_comprobante", "sucursal_id"],
  ["imputacion_de_comprobante", "porcentaje"],
];

async function puedeInsertar(c: pg.Client, tabla: string, columna: string): Promise<boolean> {
  const r = await c.query<{ p: boolean }>(
    "select has_column_privilege('pedernal_app', $1, $2, 'INSERT') as p",
    [tabla, columna],
  );
  return r.rows[0]?.p === true;
}

async function previas(hasta: string): Promise<string[]> {
  return (await readdir(CARPETA_DE_MIGRACIONES))
    .filter((n) => /^\d{4}_[a-z0-9_]+\.sql$/.test(n) && n < hasta)
    .sort();
}

describe.skipIf(base === null)("0130: permisos de escritura de los gastos", () => {
  const b = () => base as BaseDePruebas;

  it("antes de 0130 el rol de la aplicación no escribe nada de lo que 0129 dejó cerrado; después, solo esas columnas y nada más", async () => {
    const previa = await baseConMigraciones(b(), await previas(ARCHIVO));
    try {
      for (const [tabla, columna] of COLUMNAS_QUE_ABRE) {
        expect(await puedeInsertar(previa.cliente, tabla, columna), `${tabla}.${columna}`).toBe(
          false,
        );
      }
      await previa.cliente.query(await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8"));
      for (const [tabla, columna] of COLUMNAS_QUE_ABRE) {
        expect(await puedeInsertar(previa.cliente, tabla, columna), `${tabla}.${columna}`).toBe(
          true,
        );
      }
      // Nada más: la fecha de registro la pone la base; la imputación no se actualiza ni se borra; el comprobante no gana otras columnas.
      expect(
        await puedeInsertar(previa.cliente, "imputacion_de_comprobante", "registrado_en"),
      ).toBe(false);
      const otros = await previa.cliente.query<{ p: string }>(
        `select privilege_type as p from information_schema.role_table_grants
         where grantee = 'pedernal_app' and table_name = 'imputacion_de_comprobante' order by 1`,
      );
      expect(otros.rows.map((r) => r.p)).toEqual(["SELECT"]);
      const columnasDeLaImputacion = await previa.cliente.query<{ c: string }>(
        `select column_name as c from information_schema.column_privileges
         where grantee = 'pedernal_app' and table_name = 'imputacion_de_comprobante' and privilege_type in ('UPDATE', 'DELETE')`,
      );
      expect(columnasDeLaImputacion.rows).toEqual([]);
    } finally {
      await previa.cerrar();
    }
  });

  it("necesita 0129: sin ella se NIEGA con un mensaje claro y no cambia nada", async () => {
    const previa = await baseConMigraciones(b(), await previas("0129_"));
    try {
      await expect(
        previa.cliente.query(await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8")),
      ).rejects.toThrow(/necesita 0129/);
    } finally {
      await previa.cerrar();
    }
  });

  it("la reversión frena si hay un gasto (sin borrar nada, ni con confirmación) y sin datos quita los permisos y se puede repetir", async () => {
    const previa = await baseConMigraciones(b(), await previas("9999_"));
    try {
      const reversion = await REVERSION();
      await sembrarMarcaPrincipalDePrueba(previa.aparte.base.dueno);
      const m = await crearMundo(previa.cliente);
      const proveedor = await proveedorDeBase(previa.cliente, m);
      await gastoDeBase(previa.cliente, m, proveedor);
      await sinConfirmar(previa.cliente, async () => {
        for (const confirmar of [false, true]) {
          if (confirmar)
            await previa.cliente.query("set local pedernal.confirmar_reversion = 'SI'");
          const frena = await intentoDelDueno(previa.cliente, reversion);
          expect(frena.ok ? "" : frena.codigo).toBe("55000");
        }
      });
      expect(await puedeInsertar(previa.cliente, "comprobante_de_proveedor", "naturaleza")).toBe(
        true,
      );
      expect(
        (
          await previa.cliente.query<{ n: number }>(
            "select count(*)::int as n from comprobante_de_proveedor where naturaleza = 'GASTO'",
          )
        ).rows[0]?.n,
      ).toBe(1);
    } finally {
      await previa.cerrar();
    }

    const limpia = await baseConMigraciones(b(), await previas("9999_"));
    try {
      const reversion = await REVERSION();
      await limpia.cliente.query("begin");
      try {
        acepta(await intentoDelDueno(limpia.cliente, reversion));
        acepta(await intentoDelDueno(limpia.cliente, reversion));
        await limpia.cliente.query("commit");
      } catch (error) {
        await limpia.cliente.query("rollback");
        throw error;
      }
      for (const [tabla, columna] of COLUMNAS_QUE_ABRE) {
        expect(await puedeInsertar(limpia.cliente, tabla, columna), `${tabla}.${columna}`).toBe(
          false,
        );
      }
      expect(
        (await limpia.cliente.query("select 1 from migracion where nombre = $1", [ARCHIVO]))
          .rowCount,
      ).toBe(0);
    } finally {
      await limpia.cerrar();
    }
  });
});
