import { describe, expect, it } from "vitest";
import { opcionesDeFichas } from "./etiqueta-de-ficha";

const ficha = (parteId: string, altaEn: string, indistinguible = true) => ({
  parteId,
  nombre: "Juan Ríos",
  indistinguible,
  altaEn: new Date(altaEn),
});

describe("opciones de fichas parecidas", () => {
  it("dos homónimos se distinguen por su alta, en hora de Argentina, y se pueden elegir", () => {
    const r = opcionesDeFichas(
      [ficha("a", "2026-03-01T12:00:00Z"), ficha("b", "2026-05-01T12:00:00Z")],
      () => "mismo teléfono",
    );
    expect(new Set(r.map((o) => o.etiqueta)).size).toBe(2);
    expect(r[0]?.etiqueta).toContain("01/03/2026 09:00");
    expect(r.map((o) => o.indistinguible)).toEqual([false, false]);
  });

  it("si ni el alta las separa, ninguna se puede elegir", () => {
    const r = opcionesDeFichas(
      [ficha("a", "2026-03-01T12:00:00Z"), ficha("b", "2026-03-01T12:00:20Z")],
      () => "mismo teléfono",
    );
    expect(r.map((o) => o.indistinguible)).toEqual([true, true]);
  });
});
