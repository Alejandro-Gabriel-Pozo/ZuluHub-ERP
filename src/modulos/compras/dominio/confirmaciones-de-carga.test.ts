import { describe, expect, it } from "vitest";
import { leerConfirmaciones } from "./confirmaciones-de-carga";

describe("lo confirmado al cargar un comprobante (DEC-COM-287)", () => {
  it("ausente es «nada confirmado»", () => {
    expect(leerConfirmaciones(undefined)).toBeNull();
    expect(leerConfirmaciones(null)).toBeNull();
  });

  it("sin la diferencia queda vacío; con ella se conserva el texto tal cual", () => {
    expect(leerConfirmaciones({})).toStrictEqual({});
    expect(leerConfirmaciones({ diferencia: undefined })).toStrictEqual({});
    expect(leerConfirmaciones({ diferencia: "12.50" })).toStrictEqual({ diferencia: "12.50" });
    expect(leerConfirmaciones({ diferencia: "" })).toStrictEqual({ diferencia: "" });
  });

  it.each([
    ["un texto", "12.50"],
    ["un número", 12],
    ["una lista", []],
    ["un campo de más", { diferencia: "1", otro: "2" }],
    ["otro campo solo", { otro: "2" }],
    ["la diferencia como número", { diferencia: 1 }],
    ["la diferencia nula", { diferencia: null }],
  ])("rechaza %s", (_caso, valor) => {
    expect(leerConfirmaciones(valor)).toBeUndefined();
  });
});
