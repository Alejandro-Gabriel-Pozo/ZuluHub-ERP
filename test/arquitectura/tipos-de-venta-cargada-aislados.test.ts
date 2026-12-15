import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Los tipos de un comprobante de venta cargado (los nueve de siempre más el tique factura A, el tique y la factura T; CVC-0a, DEC-CVC-030) son una lista PROPIA de la primitiva `comprobante-fiscal`
 * (`tipos-de-venta-cargada.ts`). Fiscal (que emite) y Compras no pueden importarla: así los tres tipos nuevos NO SE PUEDEN EMITIR ni se mezclan con una compra por construcción (los `switch` y las tablas de
 * Fiscal no los tienen). Previene: que el facturador emita un tique o una factura T, o que Compras acepte uno, por el solo hecho de usar la lista extendida. La regla mira lo que importa cada archivo de
 * `src/modulos/fiscal`, `src/modulos/compras` y `src/adaptadores/arca`; cada caso de abajo es una violación inyectada.
 */

const RAIZ = join(import.meta.dirname, "../..");
const IMPORTA_LA_LISTA =
  /from\s+["'][^"']*tipos-de-venta-cargada["']|import\(\s*["'][^"']*tipos-de-venta-cargada["']\s*\)/;
const importaLaLista = (texto: string): boolean => IMPORTA_LA_LISTA.test(texto);

describe("la lista extendida de tipos de venta cargada no la importan ni Fiscal ni Compras ni el adaptador de ARCA", () => {
  it("ningún archivo de fiscal, compras ni del adaptador de ARCA la importa", () => {
    const archivos = [
      ...globSync("src/modulos/fiscal/**/*.{ts,tsx}", { cwd: RAIZ }),
      ...globSync("src/modulos/compras/**/*.{ts,tsx}", { cwd: RAIZ }),
      ...globSync("src/adaptadores/arca/**/*.{ts,tsx}", { cwd: RAIZ }),
    ];
    expect(archivos.length).toBeGreaterThan(100);
    const infractores = archivos.filter((f) => importaLaLista(readFileSync(join(RAIZ, f), "utf8")));
    expect(infractores).toEqual([]);
  });

  it("violación inyectada: un import de la lista (estático, de tipo o dinámico) se detecta", () => {
    expect(
      importaLaLista(
        'import { TIPOS_DE_VENTA_CARGADA } from "../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";',
      ),
    ).toBe(true);
    expect(
      importaLaLista('import type { TipoDeVentaCargada } from "./tipos-de-venta-cargada";'),
    ).toBe(true);
    expect(importaLaLista('const m = await import("../x/tipos-de-venta-cargada");')).toBe(true);
    expect(
      importaLaLista(
        'export { esTipoDeVentaCargada } from "../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";',
      ),
    ).toBe(true);
  });

  it("lo que no es la lista no se confunde: la de nueve y un comentario no cuentan", () => {
    expect(
      importaLaLista(
        'import { TIPOS_DE_COMPROBANTE_FISCAL } from "../../primitivas/comprobante-fiscal/tipos-de-comprobante";',
      ),
    ).toBe(false);
    expect(importaLaLista("// tipos-de-venta-cargada es de venta_sin_emision")).toBe(false);
  });
});
