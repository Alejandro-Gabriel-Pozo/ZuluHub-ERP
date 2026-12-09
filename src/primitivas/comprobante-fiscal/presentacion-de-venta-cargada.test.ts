import { describe, expect, it } from "vitest";
import { TIPOS_DE_VENTA_CARGADA } from "./tipos-de-venta-cargada";
import { importeConSigno, letraDelTipo, tratamientoDelTipo } from "./presentacion-de-venta-cargada";

describe("tratamientoDelTipo", () => {
  it("los nueve de siempre llevan desglose; el tique factura A, el tique y la factura T, solo el total", () => {
    for (const tipo of TIPOS_DE_VENTA_CARGADA) {
      const solo = ["TIQUE_FACTURA_A", "TIQUE", "FACTURA_T"].includes(tipo);
      expect(tratamientoDelTipo(tipo), tipo).toBe(solo ? "SOLO_TOTAL" : "CON_DESGLOSE");
    }
  });

  it("un tipo desconocido no tiene tratamiento (cierra)", () => {
    expect(tratamientoDelTipo("TIQUE_FACTURA_B")).toBeNull();
    expect(tratamientoDelTipo("")).toBeNull();
    expect(tratamientoDelTipo("factura_a")).toBeNull();
  });
});

describe("letraDelTipo", () => {
  it("sale de la ficha de la primitiva; el tique no lleva letra; un tipo desconocido es undefined", () => {
    expect(letraDelTipo("FACTURA_A")).toBe("A");
    expect(letraDelTipo("NOTA_CREDITO_B")).toBe("B");
    expect(letraDelTipo("FACTURA_T")).toBe("T");
    expect(letraDelTipo("TIQUE")).toBeNull();
    expect(letraDelTipo("OTRO")).toBeUndefined();
  });
});

describe("importeConSigno", () => {
  it("la nota de crédito lleva el signo menos; la factura y la nota de débito, no", () => {
    expect(importeConSigno("NOTA_DE_CREDITO", "1210.50")).toBe("-1210.50");
    expect(importeConSigno("FACTURA", "1210.50")).toBe("1210.50");
    expect(importeConSigno("NOTA_DE_DEBITO", "10.00")).toBe("10.00");
    expect(importeConSigno("TIQUE", "5.00")).toBe("5.00");
  });

  it("el cero no lleva signo y no hay redondeo ni flotantes: el texto pasa exacto", () => {
    expect(importeConSigno("NOTA_DE_CREDITO", "0.00")).toBe("0.00");
    expect(importeConSigno("NOTA_DE_CREDITO", "9999999999999999.99")).toBe("-9999999999999999.99");
    expect(importeConSigno("NOTA_DE_CREDITO", "0.10")).toBe("-0.10");
  });

  it("un texto que no es un decimal exacto se rechaza", () => {
    for (const malo of ["", "-5.00", "1e3", "1,50", " 5", "NaN"]) {
      expect(importeConSigno("FACTURA", malo), malo).toBeNull();
    }
  });
});
