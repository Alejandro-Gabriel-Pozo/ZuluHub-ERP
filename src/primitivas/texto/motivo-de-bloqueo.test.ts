import { describe, expect, it } from "vitest";
import { LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO, motivoDeBloqueoDesdeTexto } from "./motivo-de-bloqueo";

describe("motivo de un bloqueo", () => {
  it("acepta un motivo corriente, con acentos y signos de la lista, y recorta los extremos", () => {
    expect(
      motivoDeBloqueoDesdeTexto("  Casamiento Ramos–Ibarra (alojamiento de la familia) "),
    ).toEqual({
      ok: true,
      valor: "Casamiento Ramos–Ibarra (alojamiento de la familia)",
    });
  });

  it("el largo es de 1 a 200 caracteres, contados por carácter", () => {
    expect(motivoDeBloqueoDesdeTexto("a".repeat(LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO))).toMatchObject(
      { ok: true },
    );
    expect(motivoDeBloqueoDesdeTexto("a".repeat(LARGO_MAXIMO_DEL_MOTIVO_DE_BLOQUEO + 1)).ok).toBe(
      false,
    );
    expect(motivoDeBloqueoDesdeTexto("   ").ok).toBe(false);
  });

  it("exige una letra y rechaza lo que no está en la lista de permitidos", () => {
    for (const malo of [
      "123",
      "<b>x</b>",
      "con\nsalto",
      "¿Por qué?",
      "50% $",
      "emoji 😀",
      "=SUMA(A1)",
    ]) {
      expect(motivoDeBloqueoDesdeTexto(malo).ok, malo).toBe(false);
    }
  });
});
