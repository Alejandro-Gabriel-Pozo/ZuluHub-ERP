import { describe, expect, it } from "vitest";
import { CATALOGO_DE_CONTROLES } from "../../../capacidades/controles/catalogo";
import { TIPO_DE_CADA_CONTROL } from "./lecturas-para-revisar";

/** Previene: un control nuevo cuyas excepciones no aparezcan en «Para revisar» sin que nadie lo note. */
describe("los controles y «Para revisar»", () => {
  it("cada control del catálogo tiene su tipo", () => {
    expect(Object.keys(TIPO_DE_CADA_CONTROL)).toEqual(
      expect.arrayContaining(Object.keys(CATALOGO_DE_CONTROLES)),
    );
  });
});
