import { describe, expect, it } from "vitest";
import { ivaEnPuntosDelProducto } from "./iva-del-producto";

describe("ivaEnPuntosDelProducto", () => {
  it.each([
    ["21", "21.0000"],
    ["10.5", "10.5000"],
    ["27", "27.0000"],
    ["5", "5.0000"],
    ["2.5", "2.5000"],
    ["0", "0.0000"],
  ])("la alícuota %s lleva %s puntos", (codigo, puntos) => {
    expect(ivaEnPuntosDelProducto(codigo)).toBe(puntos);
  });

  it("exento y no gravado no llevan IVA", () => {
    expect(ivaEnPuntosDelProducto("EXENTO")).toBe("0.0000");
    expect(ivaEnPuntosDelProducto("NO_GRAVADO")).toBe("0.0000");
  });

  it.each(["", "21.0", "abc", "exento", "100", "-5", " 21"])(
    "el código %j no es de la lista: null, nunca cero",
    (codigo) => {
      expect(ivaEnPuntosDelProducto(codigo)).toBeNull();
    },
  );
});
