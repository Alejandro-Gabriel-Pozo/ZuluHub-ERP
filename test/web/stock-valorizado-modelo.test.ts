import { describe, expect, it } from "vitest";
import {
  armarElValorizado,
  type ValorizadoDeLaComposicion,
} from "../../apps/web/ui/plantillas/stock/valorizado/modelo-de-valorizado";

/** El modelo de «Valorizado»: formatea sin calcular, no muestra costo ni valor de lo que no tiene costo (nunca cero) y marca el total incompleto. */
const D1 = "22222222-2222-4222-8222-222222222222";
const base = (cambios: Partial<ValorizadoDeLaComposicion> = {}): ValorizadoDeLaComposicion => ({
  depositos: [
    { id: D1, nombre: "Salón" },
    { id: "33333333-3333-4333-8333-333333333333", nombre: "Cámara" },
  ],
  depositoId: D1,
  valorTotal: "12345.60",
  paresConUnidadesSinCosto: 0,
  filas: [],
  siguiente: null,
  ...cambios,
});
const fila = (cambios: Record<string, unknown> = {}) => ({
  articuloId: "a1",
  nombre: "Queso",
  unidadId: "KG",
  existencia: "10.0000",
  costoUnitario: "5.500000",
  valor: "55.00",
  cantidadSinCosto: "0.0000",
  ...cambios,
});

describe("armarElValorizado", () => {
  it("marca el depósito actual, formatea el total y no marca incompleto si todo tiene costo", () => {
    const v = armarElValorizado(base());
    expect(v.total).toBe("$ 12.345,60");
    expect(v.totalIncompleto).toBe(false);
    expect(v.opciones.map((o) => [o.nombre, o.actual])).toEqual([
      ["Salón", true],
      ["Cámara", false],
    ]);
    expect(v.opciones[0]?.href).toBe(`/stock/valorizado?deposito=${D1}`);
  });

  it("una fila con costo muestra existencia, costo por unidad y valor, sin unidades sin costo", () => {
    const [f] = armarElValorizado(base({ filas: [fila()] })).filas;
    expect(f).toMatchObject({
      titulo: "Queso",
      costo: "$ 5,50",
      valor: "$ 55,00",
      sinCosto: null,
    });
    expect(f?.existencia).toContain("10");
  });

  it("lo que no tiene costo no muestra costo ni valor (nunca cero) y lleva sus unidades aparte", () => {
    const v = armarElValorizado(
      base({
        paresConUnidadesSinCosto: 1,
        filas: [fila({ costoUnitario: null, valor: null, cantidadSinCosto: "4.0000" })],
      }),
    );
    expect(v.totalIncompleto).toBe(true);
    expect(v.filas[0]).toMatchObject({ costo: null, valor: null });
    expect(v.filas[0]?.sinCosto).toContain("4");
  });

  it("una fila mitad con costo y mitad sin costo muestra el valor y además las unidades sin costo", () => {
    const [f] = armarElValorizado(base({ filas: [fila({ cantidadSinCosto: "10.0000" })] })).filas;
    expect(f?.valor).toBe("$ 55,00");
    expect(f?.sinCosto).toContain("10");
  });

  it("«Siguiente» lleva a la página que sigue con el depósito y el cursor tal cual", () => {
    const v = armarElValorizado(base({ siguiente: "abc_-123" }));
    expect(v.hrefDeSiguiente).toBe(`/stock/valorizado?deposito=${D1}&despues=abc_-123`);
    expect(armarElValorizado(base()).hrefDeSiguiente).toBeNull();
  });
});
