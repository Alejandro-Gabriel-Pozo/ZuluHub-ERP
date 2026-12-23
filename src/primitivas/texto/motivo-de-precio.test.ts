import { describe, expect, it } from "vitest";
import {
  motivoDePrecioDesdeTexto,
  TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO,
} from "./motivo-de-precio";

describe("motivo de precio", () => {
  it("de 1 a 200 caracteres, con al menos una letra y sin espacios de más", () => {
    expect(TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRECIO).toBe(200);
    expect(motivoDePrecioDesdeTexto("  Acuerdo con gerencia ")).toEqual({
      ok: true,
      valor: "Acuerdo con gerencia",
    });
    expect(motivoDePrecioDesdeTexto("a".repeat(200)).ok).toBe(true);
    for (const malo of ["", "   ", "123", "a".repeat(201), "dos\nlíneas"]) {
      expect(motivoDePrecioDesdeTexto(malo).ok).toBe(false);
    }
  });
});
