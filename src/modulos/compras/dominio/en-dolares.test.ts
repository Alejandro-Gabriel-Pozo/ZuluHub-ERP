import { describe, expect, it } from "vitest";
import { camposDeHuellaEnDolares, leerEnDolares } from "./en-dolares";

const BIEN = { totalOriginal: "100", cotizacion: "1450.5" };

describe("la anotación en dólares de una factura (DEC-COM-274)", () => {
  it("ausente es «en pesos»", () => {
    expect(leerEnDolares(undefined)).toBeNull();
    expect(leerEnDolares(null)).toBeNull();
  });

  it("devuelve el total y la cotización en su texto canónico", () => {
    expect(leerEnDolares(BIEN)).toStrictEqual({
      totalOriginal: "100.00",
      cotizacion: "1450.500000",
    });
  });

  it("el menor total que se admite es un centavo", () => {
    expect(leerEnDolares({ ...BIEN, totalOriginal: "0.01" })).toStrictEqual({
      totalOriginal: "0.01",
      cotizacion: "1450.500000",
    });
  });

  it.each([
    ["un texto", "100"],
    ["un número", 100],
    ["una lista", []],
    ["un campo de más", { ...BIEN, moneda: "EUR" }],
    ["sin total", { cotizacion: "1450" }],
    ["sin cotización", { totalOriginal: "100" }],
    ["el total como número", { ...BIEN, totalOriginal: 100 }],
    ["la cotización como número", { ...BIEN, cotizacion: 1450 }],
    ["el total ilegible", { ...BIEN, totalOriginal: "cien" }],
    ["el total en cero", { ...BIEN, totalOriginal: "0" }],
    ["el total negativo", { ...BIEN, totalOriginal: "-1" }],
    ["la cotización en cero", { ...BIEN, cotizacion: "0" }],
    ["la cotización ilegible", { ...BIEN, cotizacion: "x" }],
  ])("rechaza %s", (_caso, valor) => {
    expect(leerEnDolares(valor)).toBeUndefined();
  });

  it("una lista con los dos campos colgados sigue sin ser la forma", () => {
    expect(leerEnDolares(Object.assign([], BIEN))).toBeUndefined();
  });

  it("la huella lleva el total y la cotización; en pesos no suma nada", () => {
    expect(camposDeHuellaEnDolares(undefined)).toStrictEqual([]);
    expect(
      camposDeHuellaEnDolares({ totalOriginal: "100.00", cotizacion: "1450.50" }),
    ).toStrictEqual(["en-dolares:100.00@1450.50"]);
  });
});
