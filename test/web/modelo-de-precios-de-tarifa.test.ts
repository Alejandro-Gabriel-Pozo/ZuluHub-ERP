import { describe, expect, it } from "vitest";
import {
  armarLosPrecios,
  cambiosDe,
  esSinCargo,
  type CasillaDeLaFicha,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-precios-de-tarifa";

/** La grilla de precios (DEC-RES-077). Previene: mandar lo que no se tocó, perder un «retirar» y confundir «sin cargo» con «sin precio». */
const casilla = (parcial: Partial<CasillaDeLaFicha>): CasillaDeLaFicha => {
  const c = {
    categoriaId: "doble",
    tipo: "Doble",
    productoId: "aloj",
    clave: "ADULTOS",
    adultos: 1,
    armadoId: null,
    armado: null,
    ...parcial,
  };
  return { ...c, id: `${c.productoId}-${String(c.adultos)}` };
};
const CASILLAS = [
  casilla({}),
  casilla({ adultos: 2 }),
  casilla({ productoId: "cuna", clave: "MENOR", adultos: null }),
];
const CONCEPTOS = [
  { productoId: "aloj", producto: "Alojamiento" },
  { productoId: "cuna", producto: "Cuna" },
  { productoId: "incluido", producto: "Desayuno" },
];
const armar = (precios: Record<string, string>) => armarLosPrecios(CASILLAS, precios, CONCEPTOS);

describe("la grilla de una temporada", () => {
  it("agrupa por concepto y por tipo; un concepto sin casillas no sale", () => {
    const grilla = armar({ "aloj-1": "70000.00", "cuna-null": "0.00" });
    expect(grilla.map((c) => c.producto)).toEqual(["Alojamiento", "Cuna"]);
    expect(grilla[0]?.tipos[0]?.nombre).toBe("Doble");
    expect(grilla[0]?.tipos[0]?.celdas.map((c) => [c.etiqueta, c.muestra])).toEqual([
      ["1 adulto", "$ 70.000,00"],
      ["2 adultos", "Sin precio"],
    ]);
    expect(grilla[1]?.tipos[0]?.celdas[0]?.muestra).toBe("Sin cargo");
  });

  it("solo viaja lo que cambió; vaciar un precio lo retira y escribir lo mismo no es un cambio", () => {
    const grilla = armar({ "aloj-1": "70000.00", "aloj-2": "90000.00" });
    expect(cambiosDe(grilla, {})).toEqual([]);
    expect(cambiosDe(grilla, { "aloj-1": "70000", "cuna-null": "" })).toEqual([]);
    expect(cambiosDe(grilla, { "aloj-1": "", "aloj-2": "95000", "cuna-null": "0" })).toEqual([
      {
        categoriaId: "doble",
        productoId: "aloj",
        clave: "ADULTOS",
        adultos: 1,
        armadoId: null,
        importe: null,
      },
      {
        categoriaId: "doble",
        productoId: "aloj",
        clave: "ADULTOS",
        adultos: 2,
        armadoId: null,
        importe: "95000",
      },
      {
        categoriaId: "doble",
        productoId: "cuna",
        clave: "MENOR",
        adultos: null,
        armadoId: null,
        importe: "0",
      },
    ]);
  });

  it("sin cargo es un cero escrito, no un campo vacío", () => {
    expect([esSinCargo(""), esSinCargo("0"), esSinCargo("0.00"), esSinCargo("1")]).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });
});
