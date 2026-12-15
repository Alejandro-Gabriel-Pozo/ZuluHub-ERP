import { describe, expect, it } from "vitest";
import { comoContiene, comoPrefijo, sinTildesParaBuscar } from "./como-prefijo";

describe("comoPrefijo", () => {
  it("agrega el comodín final y deja intacto un texto común", () => {
    expect(comoPrefijo("harina")).toBe("harina%");
    expect(comoPrefijo("")).toBe("%");
  });

  it("escapa %, _ y la barra, todas las veces que aparecen", () => {
    expect(comoPrefijo("50%")).toBe("50\\%%");
    expect(comoPrefijo("a_b_c")).toBe("a\\_b\\_c%");
    expect(comoPrefijo("a\\b")).toBe("a\\\\b%");
    expect(comoPrefijo("%_\\")).toBe("\\%\\_\\\\%");
  });
});

describe("comoContiene", () => {
  it("rodea con comodines, en minúsculas y sin tildes de vocal, y deja la ñ", () => {
    expect(comoContiene("Roble")).toBe("%roble%");
    expect(comoContiene("CAFÉ")).toBe("%cafe%");
    expect(comoContiene("Pingüino")).toBe("%pinguino%");
    expect(comoContiene("Añejo")).toBe("%añejo%");
  });

  it("escapa %, _ y la barra para que no ensanchen la búsqueda", () => {
    expect(comoContiene("50%")).toBe("%50\\%%");
    expect(comoContiene("a_b")).toBe("%a\\_b%");
    expect(comoContiene("a\\b")).toBe("%a\\\\b%");
  });

  it("sinTildesParaBuscar coincide con el translate de la consulta (NFD se compone antes)", () => {
    expect(sinTildesParaBuscar("e\u0301")).toBe("e");
    expect(sinTildesParaBuscar("ÁÉÍÓÚÜ")).toBe("aeiouu");
  });
});
