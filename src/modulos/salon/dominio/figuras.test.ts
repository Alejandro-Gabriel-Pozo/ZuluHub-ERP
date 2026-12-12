import fc from "fast-check";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import {
  TIPOS_DE_FIGURA,
  celdasDeFigura,
  rectanguloDeFigura,
  seCruzan,
  tipoDeFigura,
} from "./figuras";

/**
 * Las figuras del plano (0171): lista cerrada de tipos, rectángulo dentro de 14 × 9, la columna de 1 × 1, las casillas que ocupa y el cruce de dos rectángulos. Previene: una figura de un tipo que nadie declaró,
 * fuera de la cuadrícula, o una lista del dominio que se desfasa de la de la base.
 */
describe("figuras del plano", () => {
  it("los tipos del dominio son exactamente los del CHECK de la migración 0171", () => {
    const sql = readFileSync(
      join(import.meta.dirname, "../../../../migraciones/0171_figuras_del_salon.sql"),
      "utf8",
    );
    const lista = /figura_tipo_ck CHECK \(tipo IN \(([^)]*)\)\)/.exec(sql)?.[1] ?? "";
    const deLaBase = [...lista.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(deLaBase).toEqual([...TIPOS_DE_FIGURA]);
  });

  it("el tipo sale de la lista cerrada; todo lo demás se rechaza", () => {
    for (const t of TIPOS_DE_FIGURA) expect(tipoDeFigura(t)).toEqual({ ok: true, valor: t });
    for (const t of ["", "barra", "MESA", "PARED ", "TOBOGAN"]) {
      expect(tipoDeFigura(t)).toEqual({ ok: false, error: "TIPO_DE_FIGURA_INVALIDO" });
    }
  });

  it("el rectángulo entra justo en el borde y se rechaza un paso más allá", () => {
    expect(rectanguloDeFigura("PARED", { columna: 13, fila: 8, ancho: 2, alto: 2 }).ok).toBe(true);
    expect(rectanguloDeFigura("PARED", { columna: 14, fila: 8, ancho: 2, alto: 2 })).toEqual({
      ok: false,
      error: "FIGURA_FUERA_DEL_SALON",
    });
    expect(rectanguloDeFigura("PARED", { columna: 13, fila: 9, ancho: 2, alto: 2 })).toEqual({
      ok: false,
      error: "FIGURA_FUERA_DEL_SALON",
    });
    expect(rectanguloDeFigura("PARED", { columna: 0, fila: 1, ancho: 1, alto: 1 })).toEqual({
      ok: false,
      error: "FIGURA_FUERA_DEL_SALON",
    });
  });

  it("medidas que no son enteros o fuera de rango, y la columna de más de una casilla, son inválidas", () => {
    for (const r of [
      { columna: 1.5, fila: 1, ancho: 1, alto: 1 },
      { columna: 1, fila: 1, ancho: 0, alto: 1 },
      { columna: 1, fila: 1, ancho: 15, alto: 1 },
      { columna: 1, fila: 1, ancho: 1, alto: 10 },
      { columna: Number.NaN, fila: 1, ancho: 1, alto: 1 },
      { columna: 1, fila: 1, ancho: Number.POSITIVE_INFINITY, alto: 1 },
    ]) {
      expect(rectanguloDeFigura("BARRA", r)).toEqual({
        ok: false,
        error: "MEDIDAS_DE_FIGURA_INVALIDAS",
      });
    }
    expect(rectanguloDeFigura("COLUMNA", { columna: 1, fila: 1, ancho: 2, alto: 1 })).toEqual({
      ok: false,
      error: "MEDIDAS_DE_FIGURA_INVALIDAS",
    });
    expect(rectanguloDeFigura("COLUMNA", { columna: 1, fila: 1, ancho: 1, alto: 1 }).ok).toBe(true);
  });

  it("propiedad: un rectángulo válido ocupa ancho × alto casillas distintas, todas dentro de la cuadrícula", () => {
    fc.assert(
      fc.property(
        fc.record({
          columna: fc.integer({ min: 1, max: 14 }),
          fila: fc.integer({ min: 1, max: 9 }),
          ancho: fc.integer({ min: 1, max: 14 }),
          alto: fc.integer({ min: 1, max: 9 }),
        }),
        (r) => {
          const v = rectanguloDeFigura("BARRA", r);
          const entra = r.columna + r.ancho - 1 <= 14 && r.fila + r.alto - 1 <= 9;
          expect(v.ok).toBe(entra);
          if (!v.ok) return;
          const celdas = celdasDeFigura(v.valor);
          expect(celdas).toHaveLength(r.ancho * r.alto);
          expect(new Set(celdas.map((c) => `${String(c.columna)},${String(c.fila)}`)).size).toBe(
            celdas.length,
          );
          for (const c of celdas) {
            expect(c.columna).toBeGreaterThanOrEqual(1);
            expect(c.columna).toBeLessThanOrEqual(14);
            expect(c.fila).toBeGreaterThanOrEqual(1);
            expect(c.fila).toBeLessThanOrEqual(9);
          }
        },
      ),
    );
  });

  it("propiedad: dos rectángulos se cruzan si y solo si comparten alguna casilla", () => {
    const rect = fc.record({
      columna: fc.integer({ min: 1, max: 10 }),
      fila: fc.integer({ min: 1, max: 6 }),
      ancho: fc.integer({ min: 1, max: 4 }),
      alto: fc.integer({ min: 1, max: 3 }),
    });
    fc.assert(
      fc.property(rect, rect, (a, b) => {
        const casillasA = new Set(
          celdasDeFigura(a).map((c) => `${String(c.columna)},${String(c.fila)}`),
        );
        const comparten = celdasDeFigura(b).some((c) =>
          casillasA.has(`${String(c.columna)},${String(c.fila)}`),
        );
        expect(seCruzan(a, b)).toBe(comparten);
        expect(seCruzan(b, a)).toBe(comparten);
      }),
    );
  });
});
