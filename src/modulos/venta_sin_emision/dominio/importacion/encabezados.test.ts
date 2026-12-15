import { describe, expect, it } from "vitest";
import { compararEncabezado, nombreDeColumna, nombresDeColumnas } from "./encabezados";

describe("los encabezados exactos de cada formato", () => {
  it("cada formato tiene 28 columnas, sin repetir, y no se llaman igual", () => {
    for (const formato of ["CSV", "EXCEL"] as const) {
      const nombres = nombresDeColumnas(formato);
      expect(nombres).toHaveLength(28);
      expect(new Set(nombres).size).toBe(28);
    }
    expect(nombresDeColumnas("CSV")).not.toEqual(nombresDeColumnas("EXCEL"));
    expect(nombresDeColumnas("CSV")[0]).toBe("Fecha de Emisión");
    expect(nombresDeColumnas("EXCEL")[0]).toBe("Fecha");
  });

  it("coincide con el conjunto exacto y el orden es libre", () => {
    const al_revés = [...nombresDeColumnas("CSV")].reverse();
    const r = compararEncabezado(al_revés, "CSV");
    expect(r.coincide).toBe(true);
    if (r.coincide) {
      expect(r.posicionPorCampo.get("total")).toBe(0);
      expect(r.posicionPorCampo.get("fecha")).toBe(27);
      expect(r.posicionPorCampo.size).toBe(28);
    }
  });

  it("el encabezado del Excel no sirve para el CSV ni al revés", () => {
    expect(compararEncabezado(nombresDeColumnas("EXCEL"), "CSV").coincide).toBe(false);
    expect(compararEncabezado(nombresDeColumnas("CSV"), "EXCEL").coincide).toBe(false);
  });

  it("dice qué falta y qué sobra; una repetida o vacía sobra; ni mayúsculas ni acentos se perdonan", () => {
    const base = [...nombresDeColumnas("CSV")];
    const sin = base.filter((n) => n !== "Imp. Total");
    expect(compararEncabezado(sin, "CSV")).toEqual({
      coincide: false,
      faltan: ["Imp. Total"],
      sobran: [],
    });
    expect(compararEncabezado([...base, "Extra"], "CSV")).toEqual({
      coincide: false,
      faltan: [],
      sobran: ["Extra"],
    });
    expect(compararEncabezado([...base, "Moneda"], "CSV")).toEqual({
      coincide: false,
      faltan: [],
      sobran: ["Moneda"],
    });
    expect(compararEncabezado([...base, null], "CSV")).toEqual({
      coincide: false,
      faltan: [],
      sobran: [""],
    });
    const parecido = base.map((n) => (n === "Fecha de Emisión" ? "Fecha de Emision" : n));
    expect(compararEncabezado(parecido, "CSV")).toEqual({
      coincide: false,
      faltan: ["Fecha de Emisión"],
      sobran: ["Fecha de Emision"],
    });
    const minuscula = base.map((n) => (n === "Moneda" ? "moneda" : n));
    expect(compararEncabezado(minuscula, "CSV").coincide).toBe(false);
  });

  it("los espacios de las puntas y la «ó» descompuesta no cuentan; los del medio sí", () => {
    expect(nombreDeColumna("  Imp. Total ")).toBe("Imp. Total");
    expect(nombreDeColumna("Cód. Autorización")).toBe("Cód. Autorización");
    expect(nombreDeColumna("Imp.  Total")).toBe("Imp.  Total");
    const base = nombresDeColumnas("CSV").map((n) => ` ${n} `);
    expect(compararEncabezado(base, "CSV").coincide).toBe(true);
  });
});
