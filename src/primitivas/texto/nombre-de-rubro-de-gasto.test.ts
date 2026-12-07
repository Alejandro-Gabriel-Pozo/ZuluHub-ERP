import { describe, expect, it } from "vitest";
import { claveDeNombre } from "./nombre-de-producto";
import {
  codigoContableDeRubroDesdeTexto,
  LARGO_MAXIMO_DEL_CODIGO_CONTABLE_DE_RUBRO,
  LARGO_MAXIMO_DEL_NOMBRE_DE_RUBRO_DE_GASTO,
  nombreDeRubroDeGastoDesdeTexto,
} from "./nombre-de-rubro-de-gasto";

describe("nombre de un rubro de gasto", () => {
  it("acepta letras, dígitos y signos permitidos; recorta y colapsa espacios", () => {
    expect(nombreDeRubroDeGastoDesdeTexto("  Electricidad  y   gas ")).toEqual({
      ok: true,
      valor: "Electricidad y gas",
    });
    expect(nombreDeRubroDeGastoDesdeTexto("Alquiler (local 2)")).toMatchObject({ ok: true });
  });

  it("el largo es de 1 a 80: 80 pasa, 81 y vacío no", () => {
    expect(LARGO_MAXIMO_DEL_NOMBRE_DE_RUBRO_DE_GASTO).toBe(80);
    expect(nombreDeRubroDeGastoDesdeTexto("a".repeat(80))).toMatchObject({ ok: true });
    expect(nombreDeRubroDeGastoDesdeTexto("a".repeat(81))).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
    expect(nombreDeRubroDeGastoDesdeTexto("")).toEqual({ ok: false, error: "VACIO" });
    expect(nombreDeRubroDeGastoDesdeTexto("   ")).toEqual({ ok: false, error: "VACIO" });
  });

  it("exige al menos una letra", () => {
    expect(nombreDeRubroDeGastoDesdeTexto("123")).toEqual({ ok: false, error: "SIN_LETRAS" });
    expect(nombreDeRubroDeGastoDesdeTexto("Zona 2")).toMatchObject({ ok: true });
  });

  it("lista de permitidos: rechaza lo que nadie declaró (control, marcas, fórmulas, emojis)", () => {
    for (const malo of [
      "Luz\ngas",
      "Luz\tgas",
      "<b>Luz</b>",
      "=SUMA(A1)",
      "@Luz",
      "+Luz",
      "-Luz",
      "Luz​gas",
      "Luz ⚡",
      "Luz 50%",
    ]) {
      expect(nombreDeRubroDeGastoDesdeTexto(malo), malo).toMatchObject({ ok: false });
    }
  });

  it("la clave de comparación no distingue mayúsculas ni la composición de la tilde", () => {
    const compuesta = "Electricidad Ñandú";
    const descompuesta = "Electricidad Ñandú";
    const a = nombreDeRubroDeGastoDesdeTexto(compuesta);
    const b = nombreDeRubroDeGastoDesdeTexto(descompuesta.toUpperCase());
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(claveDeNombre(a.valor)).toBe(claveDeNombre(b.valor));
  });
});

describe("código contable de un rubro de gasto", () => {
  it("ausente o en blanco es «sin código»", () => {
    expect(codigoContableDeRubroDesdeTexto(undefined)).toEqual({ ok: true, valor: null });
    expect(codigoContableDeRubroDesdeTexto(null)).toEqual({ ok: true, valor: null });
    expect(codigoContableDeRubroDesdeTexto("   ")).toEqual({ ok: true, valor: null });
  });

  it("texto libre de una línea, sin exigir una letra; el largo es de 1 a 40", () => {
    expect(codigoContableDeRubroDesdeTexto(" 5.1.01 ")).toEqual({ ok: true, valor: "5.1.01" });
    expect(LARGO_MAXIMO_DEL_CODIGO_CONTABLE_DE_RUBRO).toBe(40);
    expect(codigoContableDeRubroDesdeTexto("9".repeat(40))).toMatchObject({ ok: true });
    expect(codigoContableDeRubroDesdeTexto("9".repeat(41))).toEqual({
      ok: false,
      error: "DEMASIADO_LARGO",
    });
  });

  it("misma lista de permitidos que el nombre", () => {
    for (const malo of ["5.1\n01", "=5.1", "<5.1>", "+5.1", "5.1 ⚡"]) {
      expect(codigoContableDeRubroDesdeTexto(malo), malo).toMatchObject({ ok: false });
    }
  });
});
