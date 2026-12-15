import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * La ficha de la Factura T (195, 196 y 197; `primitivas/comprobante-fiscal/tipos-de-factura-t.ts`, DEC-FIS-036) NO la importa Compras: los comprobantes de proveedor son los nueve de siempre y una T es una factura que el hotel EMITE por otro servicio de ARCA
 * (WSCT). Previene: que Compras acepte una T, o que su lista de tipos crezca por arrastre al usar una lista compartida. La regla mira lo que importa cada archivo de `src/modulos/compras` y del adaptador de ARCA de WSFE
 * (`src/adaptadores/arca`, que hoy solo habla WSFE; cuando exista el de WSCT vivirá en otra carpeta). Cada caso de abajo es una violación inyectada.
 */

const RAIZ = join(import.meta.dirname, "../..");
const IMPORTA_LA_FICHA =
  /from\s+["'][^"']*tipos-de-factura-t["']|import\(\s*["'][^"']*tipos-de-factura-t["']\s*\)/;
const importaLaFicha = (texto: string): boolean => IMPORTA_LA_FICHA.test(texto);

describe("la ficha de la Factura T no la importa Compras ni el adaptador de WSFE", () => {
  it("ningún archivo de compras ni del adaptador de ARCA la importa", () => {
    const archivos = [
      ...globSync("src/modulos/compras/**/*.{ts,tsx}", { cwd: RAIZ }),
      ...globSync("src/adaptadores/arca/**/*.{ts,tsx}", { cwd: RAIZ }),
    ];
    expect(archivos.length).toBeGreaterThan(50);
    const infractores = archivos.filter((f) => importaLaFicha(readFileSync(join(RAIZ, f), "utf8")));
    expect(infractores).toEqual([]);
  });

  it("violación inyectada: un import de la ficha (estático, de tipo o dinámico) se detecta", () => {
    expect(
      importaLaFicha(
        'import { TIPOS_DE_COMPROBANTE_T } from "../../../primitivas/comprobante-fiscal/tipos-de-factura-t";',
      ),
    ).toBe(true);
    expect(importaLaFicha('import type { TipoDeComprobanteT } from "./tipos-de-factura-t";')).toBe(
      true,
    );
    expect(importaLaFicha('const m = await import("../x/tipos-de-factura-t");')).toBe(true);
    expect(importaLaFicha('export { esTipoDeComprobanteT } from "../p/tipos-de-factura-t";')).toBe(
      true,
    );
  });

  it("lo que no es la ficha no se confunde: la de nueve y un comentario no cuentan", () => {
    expect(
      importaLaFicha(
        'import { TIPOS_DE_COMPROBANTE_FISCAL } from "../../primitivas/comprobante-fiscal/tipos-de-comprobante";',
      ),
    ).toBe(false);
    expect(importaLaFicha("// la ficha vive en tipos-de-factura-t.ts")).toBe(false);
  });
});
