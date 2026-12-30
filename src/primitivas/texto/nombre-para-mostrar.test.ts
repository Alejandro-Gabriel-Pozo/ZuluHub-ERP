import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DEL_NOMBRE_PARA_MOSTRAR,
  nombreParaMostrarDesdeTexto,
} from "./nombre-para-mostrar";

describe("nombre para mostrar", () => {
  it("el largo máximo es 40", () => {
    expect(LARGO_MAXIMO_DEL_NOMBRE_PARA_MOSTRAR).toBe(40);
  });

  it.each(["", "   ", "\n\t"])("vacío o solo blancos es «sin nombre» (%j)", (texto) => {
    expect(nombreParaMostrarDesdeTexto(texto)).toEqual({ ok: true, valor: null });
  });

  it("recorta los extremos, junta los espacios y deja NFC", () => {
    expect(nombreParaMostrarDesdeTexto("  José   Luis ")).toEqual({
      ok: true,
      valor: "José Luis",
    });
  });

  it("acepta 40 caracteres y rechaza 41", () => {
    expect(nombreParaMostrarDesdeTexto("a".repeat(40)).ok).toBe(true);
    expect(nombreParaMostrarDesdeTexto("a".repeat(41))).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
  });

  it.each([
    ["Ana\nPaz", "CARACTER_PROHIBIDO"],
    ["<b>Ana</b>", "CARACTER_PROHIBIDO"],
    ["=Ana", "CARACTER_PROHIBIDO"],
    ["+Ana", "CARACTER_PROHIBIDO"],
    ["Ana 😀", "CARACTER_PROHIBIDO"],
    ["123", "SIN_LETRAS"],
  ] as const)("rechaza %j", (texto, error) => {
    expect(nombreParaMostrarDesdeTexto(texto)).toEqual({ ok: false, error });
  });
});
