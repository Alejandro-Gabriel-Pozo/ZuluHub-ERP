import { describe, expect, it } from "vitest";
import {
  armarLaFormaDeVenta,
  porcionesDelFormulario,
  rotuloDelPaso,
} from "../../apps/web/ui/plantillas/catalogo/modelo-de-forma-de-venta";

const PERMITIDAS = [2, 4, 8] as const;

describe("armarLaFormaDeVenta", () => {
  it("ofrece una casilla por porción permitida (2, 4 y 8, nada más) con los rótulos de la venta", () => {
    const forma = armarLaFormaDeVenta(PERMITIDAS, [], true);
    expect(forma.casillas.map((c) => [c.porcion, c.rotulo, c.marcada])).toEqual([
      [2, "½", false],
      [4, "¼", false],
      [8, "⅛", false],
    ]);
    expect([forma.titulo, forma.porciones, forma.pasoMinimo, forma.guardar]).toEqual([
      "Cómo se vende",
      "Porciones",
      "Paso mínimo",
      "Guardar",
    ]);
    expect(forma.puede).toBe(true);
  });

  it("marca las porciones que el producto ya ofrece y respeta el permiso", () => {
    const forma = armarLaFormaDeVenta(PERMITIDAS, [2, 8], false);
    expect(forma.casillas.filter((c) => c.marcada).map((c) => c.porcion)).toEqual([2, 8]);
    expect(forma.puede).toBe(false);
  });
});

describe("rotuloDelPaso", () => {
  it.each([
    [[], null],
    [[2], "½"],
    [[2, 8], "⅛"],
    [[4, 2], "¼"],
    [[2, 4, 8], "⅛"],
    [[3], null],
  ] as const)("con las porciones %j el paso se nombra %j", (porciones, esperado) => {
    expect(rotuloDelPaso(porciones)).toBe(esperado);
  });
});

describe("porcionesDelFormulario", () => {
  const formulario = (...valores: (string | File)[]) => {
    const datos = new FormData();
    for (const v of valores) datos.append("porciones", v);
    return datos;
  };

  it("toma las porciones marcadas, en el orden en que vienen", () => {
    expect(porcionesDelFormulario(formulario("8", "2"))).toEqual([8, 2]);
  });

  it("sin ninguna marcada es una lista vacía («por unidad»)", () => {
    expect(porcionesDelFormulario(new FormData())).toEqual([]);
  });

  it("lo que no es un entero corto de texto sale como NaN y el servidor lo rechaza entero", () => {
    const sale = porcionesDelFormulario(
      formulario("2", "x", "-2", "2.5", "1000", new File([], "a.txt")),
    );
    expect(sale[0]).toBe(2);
    expect(sale.slice(1).every(Number.isNaN)).toBe(true);
  });

  it("ignora otros campos del formulario (la empresa o el paso no se leen)", () => {
    const datos = formulario("4");
    datos.append("empresaId", "x");
    datos.append("pasoMinimo", "0.001");
    expect(porcionesDelFormulario(datos)).toEqual([4]);
  });
});
