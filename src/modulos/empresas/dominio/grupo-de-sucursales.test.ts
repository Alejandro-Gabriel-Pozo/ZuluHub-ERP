import { describe, expect, it } from "vitest";
import { grupoValido, mismasSucursales } from "./grupo-de-sucursales";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

describe("grupo de sucursales", () => {
  it("normaliza el nombre y ordena las sucursales", () => {
    expect(grupoValido("  Lago ", [B.toUpperCase(), A])).toEqual({
      ok: true,
      valor: { nombre: "Lago", sucursalIds: [A, B] },
    });
  });

  it.each([[""], ["1234"], ["a".repeat(81)], ["<b>"], [7]])("rechaza el nombre %j", (nombre) => {
    expect(grupoValido(nombre, [A, B])).toEqual({ ok: false, error: "NOMBRE_DE_GRUPO_INVALIDO" });
  });

  it.each([[[]], [[A]], [[A, A]], [[A, "x"]], [[A, 7]], ["no es lista"]])(
    "rechaza las sucursales %j",
    (ids) => {
      expect(grupoValido("Lago", ids)).toEqual({
        ok: false,
        error: "SUCURSALES_DE_GRUPO_INVALIDAS",
      });
    },
  );

  it("distingue el exceso de la falta", () => {
    const muchas = Array.from(
      { length: 101 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    expect(grupoValido("Lago", muchas)).toEqual({
      ok: false,
      error: "DEMASIADAS_SUCURSALES_EN_GRUPO",
    });
    expect(grupoValido("Lago", muchas.slice(1)).ok).toBe(true);
  });

  it("compara conjuntos sin mirar el orden", () => {
    expect(mismasSucursales([A, B], [B, A])).toBe(true);
    expect(mismasSucursales([A], [A, B])).toBe(false);
  });
});
