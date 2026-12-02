import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION,
  descripcionDeOpcionDesdeTexto,
} from "./descripcion-de-opcion";

describe("descripción de una opción", () => {
  it("admite una línea corta con los signos del catálogo", () => {
    expect(descripcionDeOpcionDesdeTexto("Rosa: tomate y crema")).toEqual({
      ok: true,
      valor: "Rosa: tomate y crema",
    });
    expect(descripcionDeOpcionDesdeTexto("¿Picante? 100% casera ($)").ok).toBe(true);
  });

  it("el largo máximo es 120: justo pasa, uno más no", () => {
    expect(LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION).toBe(120);
    expect(descripcionDeOpcionDesdeTexto("a".repeat(120)).ok).toBe(true);
    expect(descripcionDeOpcionDesdeTexto("a".repeat(121))).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
  });

  it("rechaza vacío, solo espacios, saltos de línea, ángulos y emojis", () => {
    expect(descripcionDeOpcionDesdeTexto("")).toEqual({ ok: false, error: "VACIO" });
    expect(descripcionDeOpcionDesdeTexto("   ").ok).toBe(false);
    expect(descripcionDeOpcionDesdeTexto("dos\nlíneas").ok).toBe(false);
    expect(descripcionDeOpcionDesdeTexto("<b>negrita</b>").ok).toBe(false);
    expect(descripcionDeOpcionDesdeTexto("rica 😀").ok).toBe(false);
  });

  it("recorta los extremos y no admite empezar con + ni - (fórmulas de una hoja de cálculo)", () => {
    expect(descripcionDeOpcionDesdeTexto("  Puré mixto  ")).toEqual({
      ok: true,
      valor: "Puré mixto",
    });
    expect(descripcionDeOpcionDesdeTexto("+ crema").ok).toBe(false);
    expect(descripcionDeOpcionDesdeTexto("-crema").ok).toBe(false);
  });

  it("no exige una letra: una descripción de solo números y signos del catálogo es válida (como «100%» o «¡2x1!»)", () => {
    expect(descripcionDeOpcionDesdeTexto("100%")).toEqual({ ok: true, valor: "100%" });
    expect(descripcionDeOpcionDesdeTexto("¡2 !")).toEqual({ ok: true, valor: "¡2 !" });
  });
});
