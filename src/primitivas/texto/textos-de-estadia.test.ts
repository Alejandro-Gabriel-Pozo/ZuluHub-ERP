import { describe, expect, it } from "vitest";
import {
  TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION,
  motivoDeCancelacionDesdeTexto,
} from "./motivo-de-cancelacion-de-estadia";
import {
  TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA,
  notaDeEstadiaDesdeTexto,
} from "./nota-de-estadia";
import {
  TOPE_DE_CARACTERES_DEL_TITULAR_DE_ESTADIA,
  titularDeEstadiaDesdeTexto,
} from "./titular-de-estadia";

describe("textos de una estadía", () => {
  it("el titular: 1 a 120 caracteres, con una letra, recortado", () => {
    expect(titularDeEstadiaDesdeTexto("  Ana Pérez ")).toEqual({ ok: true, valor: "Ana Pérez" });
    expect(
      titularDeEstadiaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_TITULAR_DE_ESTADIA)).ok,
    ).toBe(true);
    expect(
      titularDeEstadiaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_TITULAR_DE_ESTADIA + 1)).ok,
    ).toBe(false);
    for (const malo of ["", "   ", "123", "<b>x</b>", "con\nsalto", "¿Quién?"]) {
      expect(titularDeEstadiaDesdeTexto(malo).ok, malo).toBe(false);
    }
  });

  it("la nota: 1 a 500 caracteres; no exige una letra", () => {
    expect(notaDeEstadiaDesdeTexto("Llega tarde (vuelo 22:40)")).toMatchObject({ ok: true });
    expect(notaDeEstadiaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA)).ok).toBe(
      true,
    );
    expect(
      notaDeEstadiaDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DE_LA_NOTA_DE_ESTADIA + 1)).ok,
    ).toBe(false);
    expect(notaDeEstadiaDesdeTexto("  ").ok).toBe(false);
    expect(notaDeEstadiaDesdeTexto("<script>").ok).toBe(false);
  });

  it("el motivo de cancelación: 1 a 200 caracteres, con una letra", () => {
    expect(motivoDeCancelacionDesdeTexto("Lo pidió el huésped")).toMatchObject({ ok: true });
    expect(
      motivoDeCancelacionDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION)).ok,
    ).toBe(true);
    expect(
      motivoDeCancelacionDesdeTexto("a".repeat(TOPE_DE_CARACTERES_DEL_MOTIVO_DE_CANCELACION + 1))
        .ok,
    ).toBe(false);
    expect(motivoDeCancelacionDesdeTexto("123").ok).toBe(false);
    expect(motivoDeCancelacionDesdeTexto("").ok).toBe(false);
  });
});
