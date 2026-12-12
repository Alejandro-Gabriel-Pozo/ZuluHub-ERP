import { describe, expect, it } from "vitest";
import {
  nombreDeArmadoDesdeTexto,
  TOPE_DE_CARACTERES_DEL_NOMBRE_DE_ARMADO,
} from "./nombre-de-armado";
import {
  descripcionDeCamaDesdeTexto,
  nombreDeCamaDesdeTexto,
  TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_CAMA,
  TOPE_DE_CARACTERES_DEL_NOMBRE_DE_CAMA,
} from "./nombre-de-cama";

describe("textos de armados y camas", () => {
  it("el nombre de un armado: 1 a 60 caracteres, con una letra, recortado", () => {
    expect(nombreDeArmadoDesdeTexto("  Doble ")).toEqual({ ok: true, valor: "Doble" });
    expect(nombreDeArmadoDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_NOMBRE_DE_ARMADO)).ok).toBe(
      true,
    );
    expect(
      nombreDeArmadoDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_NOMBRE_DE_ARMADO + 1)).ok,
    ).toBe(false);
    for (const malo of ["", "  ", "123", "<b>", "con\nsalto"]) {
      expect(nombreDeArmadoDesdeTexto(malo).ok, malo).toBe(false);
    }
  });

  it("el nombre de una cama (60) y su descripción (80)", () => {
    expect(nombreDeCamaDesdeTexto("Doble twin")).toEqual({ ok: true, valor: "Doble twin" });
    expect(descripcionDeCamaDesdeTexto("2 camas individuales")).toMatchObject({ ok: true });
    expect(nombreDeCamaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_NOMBRE_DE_CAMA + 1)).ok).toBe(
      false,
    );
    expect(
      descripcionDeCamaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_CAMA)).ok,
    ).toBe(true);
    expect(
      descripcionDeCamaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_CAMA + 1)).ok,
    ).toBe(false);
    expect(nombreDeCamaDesdeTexto("").ok).toBe(false);
    expect(descripcionDeCamaDesdeTexto("<x>").ok).toBe(false);
  });
});
