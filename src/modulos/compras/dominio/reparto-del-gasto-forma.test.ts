import { describe, expect, it, vi } from "vitest";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type * as Prorrateo from "../../../primitivas/dinero/prorrateo";
import { REGLA_ANTERIOR, REGLA_VIGENTE, repartoDelGasto } from "./reparto-del-gasto";

/**
 * El freno de forma del reparto. Las funciones reales devuelven una parte por sucursal, así que solo se alcanza sustituyéndolas por unas que devuelven una de MÁS.
 * Previene: que un reparto con partes sin sucursal a la que asignarlas siga de largo sin avisar.
 */
vi.mock("../../../primitivas/dinero/prorrateo", async (original) => {
  const real = await original<typeof Prorrateo>();
  const conUnaDeMas = <T>(partes: T[]): T[] => [...partes, ...partes.slice(0, 1)];
  return {
    ...real,
    prorratear: (...a: Parameters<typeof real.prorratear>) => conUnaDeMas(real.prorratear(...a)),
    prorratearConSobranteAlPrimero: (
      ...a: Parameters<typeof real.prorratearConSobranteAlPrimero>
    ) => conUnaDeMas(real.prorratearConSobranteAlPrimero(...a)),
  };
});

describe("reparto del gasto: un reparto con más partes que sucursales", () => {
  it.each([REGLA_ANTERIOR, REGLA_VIGENTE] as const)("aborta (regla %i)", (regla) => {
    expect(() =>
      repartoDelGasto(
        [{ concepto: "neto:21", importe: importeDesdeTexto(ARS, "100.00") }],
        [{ sucursalId: null, porcentaje: "100" }],
        regla,
      ),
    ).toThrow(new RangeError("el reparto no tiene la forma de la imputación"));
  });
});
