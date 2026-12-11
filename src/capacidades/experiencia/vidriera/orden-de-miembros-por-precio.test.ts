import { describe, expect, it } from "vitest";
import { ordenarPorMayorPrecio, precioMasAltoDe } from "./orden-de-miembros-por-precio";

type V = Readonly<{ id: string; precios: readonly string[] }>;
const ordenar = (vinos: readonly V[]) =>
  ordenarPorMayorPrecio(vinos, (v) => v.precios).map((v) => v.id);

describe("precioMasAltoDe", () => {
  it("toma el más alto, con comparación exacta de decimales", () => {
    expect(precioMasAltoDe(["900.00", "12000.50", "12000.5", "1200.00"])).toBe(12000500000n);
    // Un decimal que un número de coma flotante confundiría: 0.1 + 0.2 no es 0.3, pero acá los textos se comparan exactos.
    expect(precioMasAltoDe(["0.300000", "0.3"])).toBe(300000n);
  });
  it("sin precios, o con textos que no son un importe, no hay precio", () => {
    expect(precioMasAltoDe([])).toBeNull();
    expect(precioMasAltoDe(["", "abc", "-5", "1,50", "1.2345678"])).toBeNull();
  });
  it("ignora lo inválido y se queda con lo válido", () => {
    expect(precioMasAltoDe(["abc", "10"])).toBe(10000000n);
  });
});

describe("ordenarPorMayorPrecio", () => {
  it("va de mayor a menor precio", () => {
    expect(
      ordenar([
        { id: "a", precios: ["1000"] },
        { id: "b", precios: ["3000"] },
        { id: "c", precios: ["2000"] },
      ]),
    ).toEqual(["b", "c", "a"]);
  });
  it("con medidas vale la más cara: la botella, no la copa", () => {
    expect(
      ordenar([
        { id: "malbec-reserva", precios: ["1800", "9000"] },
        { id: "malbec-corte", precios: ["1500", "12000"] },
        { id: "rosado", precios: ["7000"] },
      ]),
    ).toEqual(["malbec-corte", "malbec-reserva", "rosado"]);
  });
  it("a igual precio queda el orden de llegada (estable), también con 10.0 y 10", () => {
    expect(
      ordenar([
        { id: "primero", precios: ["10.0"] },
        { id: "mas-caro", precios: ["20"] },
        { id: "segundo", precios: ["10"] },
        { id: "tercero", precios: ["10.00"] },
      ]),
    ).toEqual(["mas-caro", "primero", "segundo", "tercero"]);
  });
  it("los sin precio van al final y entre ellos queda el orden de llegada", () => {
    expect(
      ordenar([
        { id: "sin-1", precios: [] },
        { id: "barato", precios: ["1"] },
        { id: "sin-2", precios: ["x"] },
        { id: "caro", precios: ["5"] },
      ]),
    ).toEqual(["caro", "barato", "sin-1", "sin-2"]);
  });
  it("no muta lo que recibe y es idempotente", () => {
    const entrada: V[] = [
      { id: "a", precios: ["1"] },
      { id: "b", precios: ["2"] },
    ];
    const copia = JSON.stringify(entrada);
    const una = ordenarPorMayorPrecio(entrada, (v) => v.precios);
    expect(JSON.stringify(entrada)).toBe(copia);
    expect(ordenarPorMayorPrecio(una, (v) => v.precios)).toEqual(una);
  });
  it("una lista vacía o de uno queda igual", () => {
    expect(ordenar([])).toEqual([]);
    expect(ordenar([{ id: "solo", precios: [] }])).toEqual(["solo"]);
  });
});
