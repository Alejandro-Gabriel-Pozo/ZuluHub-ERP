import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FORMAS_DE_LA_FAMILIA_EN_LA_CARTA, esFormaDeLaFamiliaEnLaCarta } from "./formas-de-familia";

describe("formas de mostrar una familia en la carta", () => {
  it("son exactamente tres, con estos nombres", () => {
    expect([...FORMAS_DE_LA_FAMILIA_EN_LA_CARTA]).toEqual(["DESCRIPCION", "TABLA", "EN_FILA"]);
  });

  it("el CHECK de la migración 0163 repite la lista de TypeScript, sin sobrar ni faltar (una regla, un lugar)", () => {
    const sql = readFileSync(
      join(import.meta.dirname, "../../../../migraciones/0163_forma_de_la_familia_en_la_carta.sql"),
      "utf8",
    );
    const check = /CONSTRAINT familia_forma_en_la_vidriera_ck CHECK \(([^;]*)\);/.exec(sql)?.[1];
    expect(check).toBeDefined();
    const valores = [...(check ?? "").matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
    expect(valores).toEqual([...FORMAS_DE_LA_FAMILIA_EN_LA_CARTA]);
  });

  it("solo esas tres cuentan como una forma (el resto, lo que llegue de afuera, no)", () => {
    for (const forma of FORMAS_DE_LA_FAMILIA_EN_LA_CARTA)
      expect(esFormaDeLaFamiliaEnLaCarta(forma)).toBe(true);
    for (const otra of ["descripcion", "AUTOMATICO", "", " TABLA", null, undefined, 3, {}])
      expect(esFormaDeLaFamiliaEnLaCarta(otra)).toBe(false);
  });
});
