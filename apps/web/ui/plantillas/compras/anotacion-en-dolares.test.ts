import { describe, expect, it } from "vitest";
import { anotacionEnDolares } from "./anotacion-en-dolares";

const textos = { totalEnDolares: "Total en dólares", cotizacion: "Cotización" };

describe("la anotación en dólares del detalle (DEC-COM-274)", () => {
  it("muestra el total en US$ y la cotización con sus decimales; sin anotación, nada", () => {
    expect(
      anotacionEnDolares({ totalOriginal: "1210.50", cotizacion: "1475.123456" }, textos),
    ).toBe("Total en dólares: US$ 1.210,50 · Cotización: 1.475,123456");
    expect(anotacionEnDolares(null, textos)).toBeNull();
  });
});
