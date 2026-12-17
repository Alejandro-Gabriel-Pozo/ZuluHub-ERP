import { describe, expect, it } from "vitest";
import { platoConOpcion } from "./plato-con-opcion";

/**
 * El plato completo con una opción (parte fija + opción, contra precio + recargo): cada caso trae su cuenta hecha a mano, con los números de la maqueta aprobada el 16/12/2026
 * (precio $ 12.100 con IVA 21 % = $ 10.000 sin IVA; parte fija $ 3.450).
 * Previene: «sin costo» tratado como cero, un recargo que no entra al precio, un redondeo intermedio y un número de coma flotante.
 */
const BASE = {
  costoFijo: "3450.000000",
  precioConIva: "12100.000000",
  ivaEnPuntos: "21",
  recargoConIva: "0.000000",
} as const;

describe("platoConOpcion", () => {
  it("sin recargo: puré $ 420 → plato $ 3.870; food cost 38,7 %; margen 6.130 (61,3 %)", () => {
    expect(platoConOpcion({ ...BASE, costoDeLaOpcion: "420.000000" })).toEqual({
      costo: "3870.000000",
      venta: {
        precioSinIva: "10000.00",
        foodCost: "38.7",
        margen: "6130.00",
        margenPorcentaje: "61.3",
      },
    });
  });

  it("con recargo: papas fritas $ 610 y $ 1.210 de más (con IVA) → precio sin IVA 11.000; plato 4.060; 36,9 %; margen 6.940 (63,1 %)", () => {
    expect(
      platoConOpcion({ ...BASE, costoDeLaOpcion: "610.000000", recargoConIva: "1210.000000" }),
    ).toEqual({
      costo: "4060.000000",
      venta: {
        precioSinIva: "11000.00",
        foodCost: "36.9",
        margen: "6940.00",
        margenPorcentaje: "63.1",
      },
    });
  });

  it("un solo redondeo: 6 decimales exactos en las sumas y el redondeo al final (0,000001 de la opción cuenta)", () => {
    // 3450,000001 + 0,000001 = 3450,000002; el precio con recargo 12100,000001 + 0,000001 = 12100,000002.
    const r = platoConOpcion({
      ...BASE,
      costoFijo: "3450.000001",
      costoDeLaOpcion: "0.000001",
      precioConIva: "12100.000001",
      recargoConIva: "0.000001",
    });
    expect(r.costo).toBe("3450.000002");
    expect(r.venta?.precioSinIva).toBe("10000.00");
  });

  it("la opción sin costo deja el plato sin costo ni margen (nunca cero)", () => {
    expect(platoConOpcion({ ...BASE, costoDeLaOpcion: null })).toEqual({
      costo: null,
      venta: null,
    });
  });

  it("la parte fija sin costo deja el plato sin costo ni margen", () => {
    expect(platoConOpcion({ ...BASE, costoFijo: null, costoDeLaOpcion: "420.000000" })).toEqual({
      costo: null,
      venta: null,
    });
  });

  it.each([
    ["sin precio de una unidad", { precioConIva: null }],
    ["sin alícuota", { ivaEnPuntos: null }],
  ])("%s: el costo del plato se sabe, el food cost y el margen no", (_caso, cambio) => {
    expect(platoConOpcion({ ...BASE, ...cambio, costoDeLaOpcion: "420.000000" })).toEqual({
      costo: "3870.000000",
      venta: null,
    });
  });

  it("costo mayor que el precio: food cost sobre 100 y margen negativo con su signo", () => {
    const r = platoConOpcion({ ...BASE, costoFijo: "11000.000000", costoDeLaOpcion: "500.000000" });
    expect(r.venta).toEqual({
      precioSinIva: "10000.00",
      foodCost: "115.0",
      margen: "-1500.00",
      margenPorcentaje: "-15.0",
    });
  });

  it.each([
    ["costoFijo", "costo fijo"],
    ["costoDeLaOpcion", "costo de la opción"],
    ["precioConIva", "precio"],
    ["recargoConIva", "recargo"],
  ] as const)(
    "un decimal de más (7) en %s es una falla que lo nombra, no un redondeo en silencio",
    (campo, nombre) => {
      expect(() =>
        platoConOpcion({ ...BASE, costoDeLaOpcion: "420.000000", [campo]: "1.0000001" }),
      ).toThrow(new RegExp(`: ${nombre}: admite`));
    },
  );
});
