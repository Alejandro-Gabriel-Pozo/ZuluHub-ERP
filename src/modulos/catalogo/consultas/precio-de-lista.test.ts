import { describe, expect, it } from "vitest";
import { precioDeListaDe } from "./precio-de-lista";

/** La regla de «Sin precio» de la lista de Productos y de «Lo que falta» de Inicio: una sola. */
describe("precioDeListaDe", () => {
  it("un producto que no se vende no muestra precio", () => {
    expect(precioDeListaDe({ seVende: false }, false, { precio: "100" })).toBeNull();
  });

  it("con un grupo de variantes activo muestra «Según tamaño», tenga o no precio", () => {
    expect(precioDeListaDe({ seVende: true }, true, null)).toEqual({ tipo: "SEGUN_TAMANO" });
    expect(precioDeListaDe({ seVende: true }, true, { precio: "100" })).toEqual({
      tipo: "SEGUN_TAMANO",
    });
  });

  it("con precio de la empresa lo muestra; sin fila o con precio nulo es «Sin precio»", () => {
    expect(precioDeListaDe({ seVende: true }, false, { precio: "1500.00" })).toEqual({
      tipo: "EMPRESA",
      precio: "1500.00",
    });
    expect(precioDeListaDe({ seVende: true }, false, null)).toEqual({ tipo: "SIN_PRECIO" });
    expect(precioDeListaDe({ seVende: true }, false, { precio: null })).toEqual({
      tipo: "SIN_PRECIO",
    });
  });
});
