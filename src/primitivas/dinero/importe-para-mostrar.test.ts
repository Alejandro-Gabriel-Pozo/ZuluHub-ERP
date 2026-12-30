import { err, ok } from "../resultado/resultado";
import { describe, expect, it } from "vitest";
import {
  precioUnitarioParaMostrar,
  importeParaMostrar,
  importeGuardadoParaMostrar,
} from "./importe-para-mostrar";

describe("importeParaMostrar", () => {
  it.each([
    ["0.00", "0,00"],
    ["5", "5,00"],
    ["1500.5", "1.500,50"],
    ["3000.00", "3.000,00"],
    ["999", "999,00"],
    ["1000", "1.000,00"],
    ["1234567.89", "1.234.567,89"],
    ["999999999.99", "999.999.999,99"],
  ])("«%s» se muestra «%s»", (entrada, esperado) => {
    expect(importeParaMostrar(entrada)).toEqual({ ok: true, valor: esperado });
  });

  it.each([
    "",
    "1.234",
    "-5.00",
    "1,50",
    "abc",
    " 5",
    "5 ",
    "1.234.567",
    "5.",
    ".5",
    "1000000000.00",
    "5.005",
    "٣",
  ])("«%s» no se puede mostrar (falla cerrada)", (entrada) => {
    expect(importeParaMostrar(entrada)).toEqual({ ok: false, error: "IMPORTE_NO_MOSTRABLE" });
  });
});

describe("precioUnitarioParaMostrar: el precio como lo guarda la base, sin redondear nunca", () => {
  it.each([
    ["500.000000", "500,00"],
    ["500", "500,00"],
    ["100", "100,00"],
    ["1000.500000", "1.000,50"],
    ["2500.750000", "2.500,75"],
    ["0.000000", "0,00"],
    ["999999999.990000", "999.999.999,99"],
  ])("«%s» se muestra «%s»", (entrada, esperado) => {
    expect(precioUnitarioParaMostrar(entrada)).toEqual({ ok: true, valor: esperado });
  });

  it.each(["100.125000", "0.000001", "12.345", "8.333333", "100.005000"])(
    "«%s» tiene más de dos decimales: no hay precio por unidad",
    (entrada) => {
      expect(precioUnitarioParaMostrar(entrada)).toEqual({ ok: true, valor: null });
    },
  );

  it.each([
    "",
    "abc",
    "-1.000000",
    "1,500",
    "5.",
    "1.5.",
    ".500",
    "1000000000.000000",
    "a1.125",
    "1.125a",
  ])("«%s» no es un precio (falla cerrada)", (entrada) => {
    expect(precioUnitarioParaMostrar(entrada)).toEqual({
      ok: false,
      error: "IMPORTE_NO_MOSTRABLE",
    });
  });
});

describe("un importe guardado, más grande que lo que se tipea", () => {
  it("muestra hasta 16 enteros y rechaza lo demás; el tope de lo tipeado no cambia", () => {
    expect(importeGuardadoParaMostrar("1987654321.00")).toEqual(ok("1.987.654.321,00"));
    expect(importeGuardadoParaMostrar("9999999999999999.99")).toEqual(
      ok("9.999.999.999.999.999,99"),
    );
    for (const no of ["10000000000000000", "-1", "1.234", "", "1e3"]) {
      expect(importeGuardadoParaMostrar(no), no).toEqual(err("IMPORTE_NO_MOSTRABLE"));
    }
    expect(importeParaMostrar("1987654321.00").ok).toBe(false);
    // Hasta 9 enteros las dos dicen lo mismo.
    for (const texto of ["0", "5", "1500.5", "3000.00", "999999999.99"]) {
      expect(importeGuardadoParaMostrar(texto), texto).toEqual(importeParaMostrar(texto));
    }
  });
});
