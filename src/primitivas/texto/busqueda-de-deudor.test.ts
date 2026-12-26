import { describe, expect, it } from "vitest";
import { alcanzaParaBuscarDeudor, numerosDeUnDocumentoBuscado } from "./busqueda-de-deudor";

describe("lo que alcanza para buscar un deudor", () => {
  it("pide tres letras o números; los signos y espacios no cuentan", () => {
    expect(["Li", "a b", " 1.2 ", "--..", ""].map(alcanzaParaBuscarDeudor)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(["Paz", "ñu1", "123", "a b c"].map(alcanzaParaBuscarDeudor)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("un documento se escribe con o sin puntos y guiones; con una letra ya no es un documento", () => {
    expect(numerosDeUnDocumentoBuscado("20-12345678-9")).toBe("20123456789");
    expect(numerosDeUnDocumentoBuscado("12.345.678")).toBe("12345678");
    expect(numerosDeUnDocumentoBuscado("12")).toBeNull();
    expect(numerosDeUnDocumentoBuscado("123a")).toBeNull();
    expect(numerosDeUnDocumentoBuscado("Paz")).toBeNull();
  });
});
