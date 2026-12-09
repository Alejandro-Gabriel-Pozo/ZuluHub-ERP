import pg from "pg";
import { describe, expect, inject, it, vi } from "vitest";
import {
  ALICUOTAS_DE_COMPROBANTE,
  NUMERO_DE_COMPROBANTE_MAXIMO,
  NUMERO_DE_COMPROBANTE_MINIMO,
  PUNTO_DE_VENTA_MAXIMO,
  PUNTO_DE_VENTA_MINIMO,
} from "../../src/primitivas/comprobante-fiscal/tipos-de-comprobante";
import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  TIPOS_DE_VENTA_CARGADA,
} from "../../src/primitivas/comprobante-fiscal/tipos-de-venta-cargada";

/**
 * Migración 0154: la base copia lo que la primitiva `comprobante-fiscal` (fuente única, CVC-0a) define: los doce tipos de una venta cargada (los nueve de siempre y el tique factura A, el tique y la factura T; 0158), las ocho alícuotas y los límites del punto de venta y del número.
 * Lee las restricciones REALES de la base migrada y falla si difieren de la primitiva. Previene: que el código acepte un tipo, una alícuota o un número que la base rechaza (o al revés).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

/** Los literales de una lista `IN (…)` o `ANY (ARRAY[…])` de la definición de una restricción, en orden. */
function literales(definicion: string): string[] {
  return [...definicion.matchAll(/'([^']*)'::text/g)].map((m) => m[1] as string);
}

describe.skipIf(base === null)(
  "paridad entre la base (0154) y la primitiva comprobante-fiscal",
  () => {
    const definicionDe = async (restriccion: string): Promise<string> => {
      const c = new pg.Client({ connectionString: (base as { dueno: string }).dueno });
      await c.connect();
      try {
        const { rows } = await c.query<{ def: string }>(
          "select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1",
          [restriccion],
        );
        expect(rows.length, restriccion).toBe(1);
        return (rows[0] as { def: string }).def;
      } finally {
        await c.end();
      }
    };

    it.each(["cvc_c_tipo_ck", "nipe_tipo_ck"])(
      "%s admite exactamente los doce tipos de venta cargada de la primitiva",
      async (restriccion) => {
        expect([...literales(await definicionDe(restriccion))].sort()).toEqual(
          [...TIPOS_DE_VENTA_CARGADA].sort(),
        );
      },
    );

    it("cvc_c_clase_ck admite exactamente las clases de la ficha de la primitiva", async () => {
      const clases = new Set(Object.values(FICHA_DE_TIPO_DE_VENTA_CARGADA).map((f) => f.clase));
      expect([...literales(await definicionDe("cvc_c_clase_ck"))].sort()).toEqual(
        [...clases].sort(),
      );
    });

    it.each(["cvc_alicuota_ck", "lvc_alicuota_ck", "ipavc_alicuota_ck"])(
      "%s admite exactamente las ocho alícuotas de la primitiva",
      async (restriccion) => {
        expect([...literales(await definicionDe(restriccion))].sort()).toEqual(
          [...ALICUOTAS_DE_COMPROBANTE].sort(),
        );
      },
    );

    it("el número del punto y el del comprobante tienen los límites de la primitiva", async () => {
      // Postgres guarda `BETWEEN a AND b` como `(numero >= a) AND (numero <= b)`.
      const entre = (def: string) => {
        const minimo = /numero\)? >= (\d+)/.exec(def)?.[1];
        const maximo = /numero\)? <= (\d+)/.exec(def)?.[1];
        return [[Number(minimo), Number(maximo)]];
      };
      expect(entre(await definicionDe("pve_numero_ck"))).toEqual([
        [PUNTO_DE_VENTA_MINIMO, PUNTO_DE_VENTA_MAXIMO],
      ]);
      for (const restriccion of ["cvc_c_numero_ck", "nipe_numero_ck"]) {
        expect(entre(await definicionDe(restriccion)), restriccion).toEqual([
          [NUMERO_DE_COMPROBANTE_MINIMO, NUMERO_DE_COMPROBANTE_MAXIMO],
        ]);
      }
    });
  },
);
