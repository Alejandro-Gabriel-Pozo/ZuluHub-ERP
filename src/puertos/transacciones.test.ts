import { describe, expect, it } from "vitest";
import { esErrorDePersistencia } from "./transacciones";

describe("esErrorDePersistencia", () => {
  it("reconoce un objeto con campo `tipo` (lectura laxa heredada de las copias)", () => {
    expect(esErrorDePersistencia({ tipo: "AccesoDenegado" })).toBe(true);
    expect(esErrorDePersistencia({ tipo: "Unicidad", restriccion: "x" })).toBe(true);
  });

  it("no reconoce lo que no es un objeto con `tipo`, y `null` no lanza", () => {
    expect(esErrorDePersistencia(null)).toBe(false);
    expect(esErrorDePersistencia(undefined)).toBe(false);
    expect(esErrorDePersistencia("SIN_PERMISO")).toBe(false);
    expect(esErrorDePersistencia(42)).toBe(false);
    expect(esErrorDePersistencia(new Error("boom"))).toBe(false);
    expect(esErrorDePersistencia({ codigo: "EMPRESA_NO_OPERA" })).toBe(false);
  });
});
