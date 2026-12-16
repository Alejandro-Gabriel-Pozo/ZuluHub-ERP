import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "./importe";
import { ARS } from "./moneda";
import {
  esPasoDeRedondeo,
  esVariacionValida,
  multiplicarPorPersonas,
  PASOS_DE_REDONDEO,
  variarPorcentaje,
  type PasoDeRedondeo,
} from "./variacion-de-tarifa";

const pesos = (t: string) => importeDesdeTexto(ARS, t);
const variar = (base: string, puntos: string, paso: PasoDeRedondeo) => {
  const r = variarPorcentaje(pesos(base), puntos, paso);
  return r.ok ? importeATexto(r.valor) : r.error;
};

describe("variación porcentual de una tarifa (DEC-RES-052/053)", () => {
  it("la lista de pasos es exactamente la de la decisión, en orden", () => {
    expect(PASOS_DE_REDONDEO).toEqual(["0.01", "1", "10", "100", "1000"]);
  });

  it("solo los pasos de la lista son pasos", () => {
    for (const p of PASOS_DE_REDONDEO) expect(esPasoDeRedondeo(p)).toBe(true);
    for (const p of ["0.1", "50", "1000.00", "01", "", "10000", "-1"]) {
      expect(esPasoDeRedondeo(p)).toBe(false);
    }
  });

  it("sube y baja un porcentaje y redondea al paso, con la mitad hacia arriba", () => {
    expect(variar("70000.00", "15", "1000")).toBe("81000.00"); // 80.500 → 81.000 (mitad sube)
    expect(variar("70000.00", "15", "100")).toBe("80500.00");
    expect(variar("70000.00", "14.99", "1000")).toBe("80000.00"); // 80.493 → 80.000
    expect(variar("70000.00", "-10", "1")).toBe("63000.00");
    expect(variar("100.00", "33.33", "0.01")).toBe("133.33");
    expect(variar("100.00", "0.005", "0.01")).toBe("VARIACION_INVALIDA");
    expect(variar("10.00", "0.05", "0.01")).toBe("10.01"); // 10,005 → 10,01
    expect(variar("10.00", "0.04", "0.01")).toBe("10.00"); // 10,004 → 10,00
    expect(variar("149.00", "0", "100")).toBe("100.00"); // 149 → 100 (no llega a la mitad)
    expect(variar("150.00", "0", "100")).toBe("200.00"); // la mitad exacta sube
    expect(variar("250.00", "0", "100")).toBe("300.00"); // la mitad sube aunque el entero sea par
    expect(variar("49.99", "0", "100")).toBe("0.00");
  });

  it("los límites: −100 % deja cero, +1000 % multiplica por once; fuera de ellos, inválida", () => {
    expect(variar("70000.00", "-100", "1")).toBe("0.00");
    expect(variar("70000.00", "1000", "1")).toBe("770000.00");
    expect(variar("70000.00", "-100.01", "1")).toBe("VARIACION_INVALIDA");
    expect(variar("70000.00", "1000.01", "1")).toBe("VARIACION_INVALIDA");
  });

  it("esVariacionValida dice lo mismo que el cálculo", () => {
    for (const t of ["-100", "0", "15.5", "1000"]) expect(esVariacionValida(t)).toBe(true);
    for (const t of ["-100.01", "1000.01", "1.234", "+1", ""])
      expect(esVariacionValida(t)).toBe(false);
  });

  it("una variación mal escrita no se interpreta", () => {
    for (const t of ["", "abc", "+10", "10,5", "1e2", "-0", "010", " 10", "10.123"]) {
      expect(variar("100.00", t, "1")).toBe("VARIACION_INVALIDA");
    }
  });

  it("multiplica por una cantidad entera de personas, de 0 a 99", () => {
    const m = (precio: string, n: number) => {
      const r = multiplicarPorPersonas(pesos(precio), n);
      return r.ok ? importeATexto(r.valor) : r.error;
    };
    expect(m("15000.50", 3)).toBe("45001.50");
    expect(m("15000.50", 0)).toBe("0.00");
    expect(m("1.00", 99)).toBe("99.00");
    for (const n of [-1, 100, 1.5, Number.NaN]) expect(m("1.00", n)).toBe("CANTIDAD_INVALIDA");
  });
});
