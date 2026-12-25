import { describe, expect, it } from "vitest";
import { casillasDe, tiposSinPrecio, type ConceptoATarifar } from "./grilla";

/** Qué precios pide una temporada. Previene: avisar «Faltan precios» donde no falta, o callar uno que deja una noche sin tarifa. */
const DOBLE = { id: "doble", maximoAdultos: 2, maximoMenores: 0, armados: ["mat", "twin"] };
const TRIPLE = { id: "triple", maximoAdultos: 3, maximoMenores: 1, armados: [] };

const concepto = (cobro: ConceptoATarifar["cobro"], incluido = false): ConceptoATarifar => ({
  productoId: `p-${cobro}`,
  cobro,
  incluido,
});
const valores = (categoriaId: string, c: ConceptoATarifar, tipo = DOBLE) =>
  casillasDe(c.cobro, tipo).map((casilla) => ({
    ...casilla,
    categoriaId,
    productoId: c.productoId,
  }));

describe("las casillas de un concepto en un tipo", () => {
  it("por armado, una por armado admitido; sin ninguno, ninguna", () => {
    expect(casillasDe("POR_ARMADO", DOBLE)).toEqual([
      { clave: "ARMADO", adultos: null, armadoId: "mat" },
      { clave: "ARMADO", adultos: null, armadoId: "twin" },
    ]);
    expect(casillasDe("POR_ARMADO", TRIPLE)).toEqual([]);
  });

  it("por cantidad de adultos, de uno al máximo del tipo", () => {
    expect(casillasDe("POR_CANTIDAD_DE_ADULTOS", TRIPLE).map((c) => [c.clave, c.adultos])).toEqual([
      ["ADULTOS", 1],
      ["ADULTOS", 2],
      ["ADULTOS", 3],
    ]);
  });

  it("por persona, una; por menor, una solo si el tipo admite menores", () => {
    expect(casillasDe("POR_PERSONA_ADULTA", DOBLE)).toEqual([
      { clave: "ADULTO", adultos: null, armadoId: null },
    ]);
    expect(casillasDe("POR_MENOR", DOBLE)).toEqual([]);
    expect(casillasDe("POR_MENOR", TRIPLE)).toEqual([
      { clave: "MENOR", adultos: null, armadoId: null },
    ]);
  });
});

describe("los tipos sin precio", () => {
  it("falta el tipo al que le falta UNA casilla; completo, ninguno", () => {
    const c = concepto("POR_CANTIDAD_DE_ADULTOS");
    const todas = valores("doble", c);
    expect(tiposSinPrecio([c], todas, [DOBLE])).toEqual([]);
    expect(tiposSinPrecio([c], todas.slice(1), [DOBLE])).toEqual(["doble"]);
  });

  it("los precios de otro tipo o de otro concepto no cubren", () => {
    const c = concepto("POR_PERSONA_ADULTA");
    expect(tiposSinPrecio([c], valores("otro", c), [DOBLE])).toEqual(["doble"]);
    expect(tiposSinPrecio([c], [{ ...valores("doble", c)[0]!, productoId: "x" }], [DOBLE])).toEqual(
      ["doble"],
    );
  });

  it("un concepto incluido no pide precio; uno por menor, solo donde entran menores", () => {
    expect(tiposSinPrecio([concepto("POR_PERSONA_ADULTA", true)], [], [DOBLE, TRIPLE])).toEqual([]);
    expect(tiposSinPrecio([concepto("POR_MENOR")], [], [DOBLE, TRIPLE])).toEqual(["triple"]);
  });

  it("con dos conceptos, alcanza con que falte uno", () => {
    const completo = concepto("POR_PERSONA_ADULTA");
    const sinCargar = concepto("POR_CANTIDAD_DE_ADULTOS");
    expect(tiposSinPrecio([completo, sinCargar], valores("doble", completo), [DOBLE])).toEqual([
      "doble",
    ]);
  });

  it("por armado, un tipo sin armados admitidos figura como sin precio", () => {
    const c = concepto("POR_ARMADO");
    expect(tiposSinPrecio([c], valores("doble", c), [DOBLE, TRIPLE])).toEqual(["triple"]);
  });
});
