import { describe, expect, it } from "vitest";
import { textoDePoliticaDeCancelacionDesdeTexto } from "./texto-de-politica-de-cancelacion";

const leer = (texto: string) => textoDePoliticaDeCancelacionDesdeTexto(texto, 2000);

describe("texto de la política de cancelación", () => {
  it("acepta el texto del hotel con saltos de línea, viñetas y porcentajes; normaliza extremos, tabuladores y retornos", () => {
    const r = leer(
      "  •\t15 o más días antes: devolución del 70% del depósito.\r\n• Con 3 días, se pierde.  ",
    );
    expect(r).toEqual({
      ok: true,
      valor: "• 15 o más días antes: devolución del 70% del depósito.\n• Con 3 días, se pierde.",
    });
    expect(leer("   ")).toEqual({ ok: true, valor: "" });
  });

  it("rechaza lo que no está permitido y lo que pasa de 2000 caracteres", () => {
    for (const malo of ["<b>hola</b>", "hola\u202eaLoh", "hola\u200b", "😀", "a=b"]) {
      expect(leer(malo)).toEqual({ ok: false, error: "CARACTER_PROHIBIDO" });
    }
    expect(leer("a".repeat(2000)).ok).toBe(true);
    expect(leer("a".repeat(2001))).toEqual({ ok: false, error: "DEMASIADO_LARGO" });
  });
});
