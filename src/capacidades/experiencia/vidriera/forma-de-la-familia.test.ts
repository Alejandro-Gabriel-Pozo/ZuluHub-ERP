import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_COLUMNAS_DE_MEDIDAS,
  formaDeLaFamilia,
  type MiembroParaLaForma,
} from "./forma-de-la-familia";

const sencillo = (monto: string, moneda = "ARS"): MiembroParaLaForma => ({
  precio: { importe: { moneda, monto }, desde: false, medida: null },
  medidas: [],
});
const conMedidas = (...medidas: [string, string][]): MiembroParaLaForma => ({
  precio: {
    importe: { moneda: "ARS", monto: "1.00" },
    desde: true,
    medida: medidas[0]?.[0] ?? null,
  },
  medidas: medidas.map(([nombre, precio]) => ({ nombre, precio })),
});

describe("formaDeLaFamilia (FAM-2d; maqueta familias.html, estado por estado)", () => {
  it("el máximo de columnas es 3", () => {
    expect(MAXIMO_DE_COLUMNAS_DE_MEDIDAS).toBe(3);
  });

  it("Gaseosas: sin medidas y todos al mismo precio → LINEA", () => {
    expect(
      formaDeLaFamilia([sencillo("2200.00"), sencillo("2200.00"), sencillo("2200.00")]),
    ).toEqual({
      tipo: "LINEA",
    });
  });

  it("Un producto con otro precio → SUELTOS", () => {
    expect(
      formaDeLaFamilia([sencillo("2200.00"), sencillo("2200.00"), sencillo("2400.00")]),
    ).toEqual({
      tipo: "SUELTOS",
    });
  });

  it("misma cifra en otra moneda → SUELTOS", () => {
    expect(formaDeLaFamilia([sencillo("2200.00"), sencillo("2200.00", "USD")])).toEqual({
      tipo: "SUELTOS",
    });
  });

  it("un solo miembro o ninguno → SUELTOS", () => {
    expect(formaDeLaFamilia([sencillo("2200.00")])).toEqual({ tipo: "SUELTOS" });
    expect(formaDeLaFamilia([])).toEqual({ tipo: "SUELTOS" });
    expect(formaDeLaFamilia([conMedidas(["Chico", "$ 1"])])).toEqual({ tipo: "SUELTOS" });
  });

  it("Café: con medidas (3) → TABLA; el producto con otro precio simplemente trae el suyo en su celda", () => {
    const f = formaDeLaFamilia([
      conMedidas(["Chico", "$ 2.000"], ["Mediano", "$ 2.300"], ["Grande", "$ 2.600"]),
      conMedidas(["Chico", "$ 2.200"], ["Mediano", "$ 2.500"], ["Grande", "$ 2.800"]),
    ]);
    expect(f).toEqual({
      tipo: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
      celdas: [
        ["$ 2.000", "$ 2.300", "$ 2.600"],
        ["$ 2.200", "$ 2.500", "$ 2.800"],
      ],
    });
  });

  it("Una medida que falta: la celda queda null y las demás siguen en su columna", () => {
    const f = formaDeLaFamilia([
      conMedidas(["Chico", "$ 1"], ["Mediano", "$ 2"], ["Grande", "$ 3"]),
      conMedidas(["Chico", "$ 4"], ["Grande", "$ 6"]),
    ]);
    expect(f).toEqual({
      tipo: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
      celdas: [
        ["$ 1", "$ 2", "$ 3"],
        ["$ 4", null, "$ 6"],
      ],
    });
  });

  it("el orden de las columnas respeta el de cada producto aunque el primero no tenga todas las medidas", () => {
    const f = formaDeLaFamilia([
      conMedidas(["Chico", "$ 1"], ["Grande", "$ 3"]),
      conMedidas(["Chico", "$ 4"], ["Mediano", "$ 5"], ["Grande", "$ 6"]),
    ]);
    expect(f.tipo === "TABLA" && f.medidas).toEqual(["Chico", "Mediano", "Grande"]);
    const g = formaDeLaFamilia([
      conMedidas(["Mediano", "$ 2"]),
      conMedidas(["Chico", "$ 1"], ["Mediano", "$ 5"]),
    ]);
    expect(g.tipo === "TABLA" && g.medidas).toEqual(["Chico", "Mediano"]);
  });

  it("exactamente 3 medidas es tabla y 4 es lista", () => {
    const tres = (n: string) => conMedidas(["A", n], ["B", n], ["C", n]);
    const cuatro = (n: string) => conMedidas(["A", n], ["B", n], ["C", n], ["D", n]);
    expect(formaDeLaFamilia([tres("$ 1"), tres("$ 2")]).tipo).toBe("TABLA");
    expect(formaDeLaFamilia([cuatro("$ 1"), cuatro("$ 2")])).toEqual({ tipo: "LISTA" });
  });

  it("medidas distintas entre productos que suman más de 3 columnas → LISTA", () => {
    expect(
      formaDeLaFamilia([
        conMedidas(["Chico", "$ 1"], ["Mediano", "$ 2"]),
        conMedidas(["Grande", "$ 3"], ["Jarra", "$ 4"]),
      ]),
    ).toEqual({ tipo: "LISTA" });
  });

  it("algunos con medidas y otros sin → SUELTOS", () => {
    expect(formaDeLaFamilia([conMedidas(["Chico", "$ 1"]), sencillo("100.00")])).toEqual({
      tipo: "SUELTOS",
    });
    expect(formaDeLaFamilia([sencillo("100.00"), conMedidas(["Chico", "$ 1"])])).toEqual({
      tipo: "SUELTOS",
    });
  });

  it("mismo resultado sin importar el orden de los productos cuando no hay medidas", () => {
    const a = [sencillo("10.00"), sencillo("10.00"), sencillo("11.00")];
    expect(formaDeLaFamilia([...a].reverse())).toEqual(formaDeLaFamilia(a));
  });
});
