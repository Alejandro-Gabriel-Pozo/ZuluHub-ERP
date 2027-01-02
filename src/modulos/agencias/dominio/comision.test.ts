import { describe, expect, it } from "vitest";
import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { comisionesDe } from "./comision";

const de = (importe: string, porcentaje: string) => ({
  base: importeDesdeTexto(ARS, importe),
  porcentaje: porcentajeDesdeTexto(porcentaje),
});
const calcular = (...bases: ReturnType<typeof de>[]) => {
  const { total, partes } = comisionesDe(bases);
  return { total: importeATexto(total), partes: partes.map(importeATexto) };
};

describe("comisiones de agencia", () => {
  it("es el porcentaje del alojamiento, al centavo y mitad hacia arriba", () => {
    expect(calcular(de("100000.00", "10"))).toEqual({
      total: "10000.00",
      partes: ["10000.00"],
    });
    expect(calcular(de("0.05", "10"))).toEqual({ total: "0.01", partes: ["0.01"] });
  });

  it("redondea el total una sola vez y reparte el centavo al mayor resto", () => {
    // Tres veces 3,333: redondeando cada una serían 9,99; el total exacto 9,999 es 10,00.
    expect(calcular(de("33.33", "10"), de("33.33", "10"), de("33.33", "10"))).toEqual({
      total: "10.00",
      partes: ["3.34", "3.33", "3.33"],
    });
  });

  it("una habitación sin precio (cortesía) o una comisión de 0 % no reciben nada", () => {
    expect(calcular(de("0.00", "10"), de("50.00", "0"))).toEqual({
      total: "0.00",
      partes: ["0.00", "0.00"],
    });
  });
});
