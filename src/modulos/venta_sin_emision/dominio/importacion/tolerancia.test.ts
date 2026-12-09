import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { superaLaTolerancia, TOLERANCIA_DE_CIERRE_DE_IMPORTACION } from "./tolerancia";

describe("la tolerancia de cierre de la importación", () => {
  it("es de 0,10 pesos (10 centavos), un solo número", () => {
    expect(TOLERANCIA_DE_CIERRE_DE_IMPORTACION).toBe(10n);
  });

  it.each([
    [0n, false],
    [1n, false],
    [5n, false],
    [10n, false],
    [11n, true],
    [-5n, false],
    [-10n, false],
    [-11n, true],
    [13_190_085n, true],
  ])("una diferencia de %s centavos: ¿pasa? %s", (centavos, pasa) => {
    expect(superaLaTolerancia(centavos)).toBe(pasa);
  });

  it("ningún otro archivo de la importación repite el número", () => {
    const carpeta = __dirname;
    for (const nombre of readdirSync(carpeta)) {
      if (nombre.endsWith(".test.ts") || nombre === "tolerancia.ts") continue;
      const texto = readFileSync(join(carpeta, nombre), "utf8");
      expect(texto, nombre).not.toMatch(/[<>]=?\s*10n|["`]0[.,]10["`]/);
    }
  });
});
