import { describe, expect, it } from "vitest";
import { validarMarcaDeGuia } from "./grupo-en-la-guia";

describe("grupo en la guía de la carta (0127)", () => {
  it("un grupo incluido o adicional y activo se puede poner", () => {
    expect(validarMarcaDeGuia({ clase: "INCLUIDA", activo: true }, true)).toEqual({
      ok: true,
      valor: true,
    });
    expect(validarMarcaDeGuia({ clase: "ADICIONAL", activo: true }, true)).toEqual({
      ok: true,
      valor: true,
    });
  });

  it("un grupo de tamaño (variante) nunca se pone, ni activo", () => {
    expect(validarMarcaDeGuia({ clase: "VARIANTE", activo: true }, true)).toEqual({
      ok: false,
      error: "GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA",
    });
    expect(validarMarcaDeGuia({ clase: "VARIANTE", activo: false }, true)).toEqual({
      ok: false,
      error: "GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA",
    });
  });

  it("un grupo desactivado no se puede poner", () => {
    expect(validarMarcaDeGuia({ clase: "INCLUIDA", activo: false }, true)).toEqual({
      ok: false,
      error: "GRUPO_INACTIVO",
    });
  });

  it("sacar un grupo de la guía siempre se puede, sea cual sea su clase o estado", () => {
    for (const clase of ["VARIANTE", "INCLUIDA", "ADICIONAL"] as const) {
      for (const activo of [true, false]) {
        expect(validarMarcaDeGuia({ clase, activo }, false)).toEqual({ ok: true, valor: false });
      }
    }
  });
});
