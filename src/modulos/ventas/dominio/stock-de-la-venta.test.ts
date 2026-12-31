import { describe, expect, it } from "vitest";
import {
  conPosicionesUnicas,
  detalleDeLaDevolucionDeStock,
  lineasParaStockDe,
  renglonesParaStock,
  unidadesParaStock,
} from "./stock-de-la-venta";

const base = {
  id: "l1",
  posicion: 1,
  productoId: "11111111-1111-4111-8111-111111111111",
  cantidad: "2.0000",
  unidadDeVenta: "UNIDAD",
  varianteOpcionId: null,
  varianteVersionDeOpcionId: null,
  opciones: [],
};

describe("renglonesParaStock", () => {
  it("arma un renglón por línea, en el orden dado, con la cantidad en texto decimal canónico y la unidad de venta", () => {
    const r = renglonesParaStock([
      base,
      {
        ...base,
        id: "l2",
        posicion: 2,
        productoId: "22222222-2222-4222-8222-222222222222",
        cantidad: "0.5",
      },
    ]);
    expect(r).toEqual({
      ok: true,
      valor: [
        {
          renglon: "l1:0",
          posicion: 1,
          productoId: "11111111-1111-4111-8111-111111111111",
          cantidad: "2.0000",
          unidadDeVentaId: "UNIDAD",
          opciones: [],
        },
        {
          renglon: "l2:0",
          posicion: 2,
          productoId: "22222222-2222-4222-8222-222222222222",
          cantidad: "0.5000",
          unidadDeVentaId: "UNIDAD",
          opciones: [],
        },
      ],
    });
  });

  it("una línea sin variante no lleva versión de variante (ni la clave)", () => {
    const r = renglonesParaStock([base]);
    expect(r.ok && Object.keys(r.valor[0] ?? {})).not.toContain("varianteVersionDeOpcionId");
  });

  it("una línea con variante lleva la versión SELLADA, y las opciones solo con su versión (sin lo que el ticket guarda de más)", () => {
    const r = renglonesParaStock([
      {
        ...base,
        varianteOpcionId: "33333333-3333-4333-8333-333333333333",
        varianteVersionDeOpcionId: "44444444-4444-4444-8444-444444444444",
        opciones: [
          { versionDeOpcionId: "55555555-5555-4555-8555-555555555555", nombre: "Queso" } as never,
          { versionDeOpcionId: "66666666-6666-4666-8666-666666666666" },
        ],
      },
    ]);
    expect(r).toEqual({
      ok: true,
      valor: [
        {
          renglon: "l1:0",
          posicion: 1,
          productoId: "11111111-1111-4111-8111-111111111111",
          cantidad: "2.0000",
          unidadDeVentaId: "UNIDAD",
          varianteVersionDeOpcionId: "44444444-4444-4444-8444-444444444444",
          opciones: [
            { versionDeOpcionId: "55555555-5555-4555-8555-555555555555" },
            { versionDeOpcionId: "66666666-6666-4666-8666-666666666666" },
          ],
        },
      ],
    });
  });

  it("una variante sin la versión sellada (línea anterior a 0036) no se explota con un factor supuesto: falla cerrado", () => {
    expect(
      renglonesParaStock([
        base,
        { ...base, posicion: 2, varianteOpcionId: "33333333-3333-4333-8333-333333333333" },
      ]),
    ).toEqual({ ok: false, error: "VARIANTE_SIN_VERSION_SELLADA" });
  });

  it("sin líneas no hay renglones", () => {
    expect(renglonesParaStock([])).toEqual({ ok: true, valor: [] });
  });
});

describe("detalleDeLaDevolucionDeStock", () => {
  it("es solo el número del ticket: el motivo que escribe quien anula no viaja a stock", () => {
    expect(detalleDeLaDevolucionDeStock(7)).toBe("Anulación del ticket 7");
    expect(detalleDeLaDevolucionDeStock(1234)).toBe("Anulación del ticket 1234");
  });
});

describe("lineasParaStockDe (E8 §3.5)", () => {
  it("una línea común va tal cual, una sola", () => {
    expect(lineasParaStockDe(base, undefined)).toEqual([base]);
  });

  it("la línea de un combo va como sus unidades: con la posición del combo, cantidad 1 en UNIDAD, medida y opciones selladas; nunca el combo", () => {
    const combo = {
      ...base,
      posicion: 3,
      productoId: "99999999-9999-4999-8999-999999999999",
      cantidad: "1",
    };
    const lineas = lineasParaStockDe(combo, [
      {
        productoId: "22222222-2222-4222-8222-222222222222",
        varianteOpcionId: "33333333-3333-4333-8333-333333333333",
        varianteVersionDeOpcionId: "44444444-4444-4444-8444-444444444444",
        opciones: [{ versionDeOpcionId: "55555555-5555-4555-8555-555555555555" }],
      },
      {
        productoId: "22222222-2222-4222-8222-222222222222",
        varianteOpcionId: null,
        varianteVersionDeOpcionId: null,
        opciones: [],
      },
    ]);
    expect(lineas).toEqual([
      {
        id: "l1",
        unidad: 0,
        posicion: 3,
        productoId: "22222222-2222-4222-8222-222222222222",
        cantidad: "1",
        unidadDeVenta: "UNIDAD",
        varianteOpcionId: "33333333-3333-4333-8333-333333333333",
        varianteVersionDeOpcionId: "44444444-4444-4444-8444-444444444444",
        opciones: [{ versionDeOpcionId: "55555555-5555-4555-8555-555555555555" }],
      },
      {
        id: "l1",
        unidad: 1,
        posicion: 3,
        productoId: "22222222-2222-4222-8222-222222222222",
        cantidad: "1",
        unidadDeVenta: "UNIDAD",
        varianteOpcionId: null,
        varianteVersionDeOpcionId: null,
        opciones: [],
      },
    ]);
    // Dos gaseosas iguales descuentan como una línea de 2 (stock suma antes de redondear): acá solo se arman los renglones.
    expect(renglonesParaStock(lineas).ok).toBe(true);
  });

  it("un combo sin unidades no manda nada a stock", () => {
    expect(lineasParaStockDe(base, [])).toEqual([]);
  });
});

describe("conPosicionesUnicas (stock pide una posición por renglón)", () => {
  it("cada línea conserva su posición; las repetidas (las unidades de un combo) siguen a la mayor, en orden", () => {
    const en = (posicion: number, productoId: string) => ({ ...base, posicion, productoId });
    expect(
      conPosicionesUnicas([en(1, "a"), en(3, "b"), en(3, "c"), en(2, "d"), en(3, "e")]).map((l) => [
        l.posicion,
        l.productoId,
      ]),
    ).toEqual([
      [1, "a"],
      [3, "b"],
      [4, "c"],
      [2, "d"],
      [5, "e"],
    ]);
  });

  it("sin repetidas no cambia nada; sin líneas, nada", () => {
    const lineas = [base, { ...base, posicion: 2 }];
    expect(conPosicionesUnicas(lineas)).toEqual(lineas);
    expect(conPosicionesUnicas([])).toEqual([]);
  });
});

describe("unidadesParaStock", () => {
  it("una línea que no es de un combo no tiene unidades", () => {
    expect(unidadesParaStock(undefined)).toBeUndefined();
  });

  it("toma de cada unidad sellada el producto, la medida con su versión y las versiones de sus opciones", () => {
    expect(
      unidadesParaStock({
        unidades: [
          {
            productoId: "p1",
            variante: { opcionId: "o1", versionDeOpcionId: "v1" },
            opciones: [{ versionDeOpcionId: "v2" }],
          },
          { productoId: "p2", variante: null, opciones: [] },
        ],
      }),
    ).toEqual([
      {
        productoId: "p1",
        varianteOpcionId: "o1",
        varianteVersionDeOpcionId: "v1",
        opciones: [{ versionDeOpcionId: "v2" }],
      },
      { productoId: "p2", varianteOpcionId: null, varianteVersionDeOpcionId: null, opciones: [] },
    ]);
  });
});
