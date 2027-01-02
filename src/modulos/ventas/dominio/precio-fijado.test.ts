import { describe, expect, it } from "vitest";
import { precioUnitarioDesdeTexto as p } from "../../../primitivas/dinero/precio-unitario";
import { precioDeLaLineaFijado } from "./precio-fijado";

/** Previene: cobrar el precio de hoy en vez del congelado, o que una línea diga «de catálogo» con un precio que el catálogo no tiene. */
describe("el precio fijado por el servidor", () => {
  it("igual al del catálogo: queda como de catálogo, con ese importe", () => {
    expect(precioDeLaLineaFijado(p("100"), p("100.00"))).toEqual({
      origen: "CATALOGO",
      precioUnitario: p("100"),
    });
  });

  it.each([p("120"), p("99.99"), null])(
    "con el catálogo en %o se cobra el fijado, como abierto",
    (catalogo) => {
      expect(precioDeLaLineaFijado(catalogo, p("100"))).toEqual({
        origen: "ABIERTO",
        precioUnitario: p("100"),
      });
    },
  );
});
