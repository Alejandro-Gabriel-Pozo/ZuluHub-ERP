import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { propuestaDeCancelacion, type TramoDeCancelacion } from "./cancelacion";

/** Previene: proponer retener de menos o de más (parte ya devuelta o ya resuelta) y mandar lo no devuelto al destino equivocado. */
const POLITICA: readonly TramoDeCancelacion[] = [
  { horasAntes: 360, porcentajeQueSeDevuelve: 70, destinoDeLoNoDevuelto: "A_FAVOR" },
  { horasAntes: 96, porcentajeQueSeDevuelve: 0, destinoDeLoNoDevuelto: "A_FAVOR" },
  { horasAntes: 0, porcentajeQueSeDevuelve: 0, destinoDeLoNoDevuelto: "RETENCION" },
];
const proponer = (horas: number, total: string, yaResuelto = "0.00", libre = total) => {
  const p = propuestaDeCancelacion(POLITICA, horas, {
    total: importeDesdeTexto(ARS, total),
    yaResuelto: importeDesdeTexto(ARS, yaResuelto),
    libre: importeDesdeTexto(ARS, libre),
  });
  return [importeATexto(p.importe), p.destino];
};

describe("lo propuesto al cancelar", () => {
  it("el destino y el porcentaje salen del tramo que se cumple", () => {
    expect(proponer(400, "100.00")).toEqual(["30.00", "A_FAVOR"]);
    expect(proponer(360, "100.00")).toEqual(["30.00", "A_FAVOR"]);
    expect(proponer(359, "100.00")).toEqual(["100.00", "A_FAVOR"]);
    expect(proponer(95, "100.00")).toEqual(["100.00", "RETENCION"]);
    expect(proponer(-5, "100.00")).toEqual(["100.00", "RETENCION"]);
  });
  it("se calcula sobre lo depositado, descuenta lo ya resuelto y no pasa lo que queda", () => {
    expect(proponer(400, "100.00", "0.00", "30.00")).toEqual(["30.00", "A_FAVOR"]);
    expect(proponer(400, "100.00", "0.00", "10.00")).toEqual(["10.00", "A_FAVOR"]);
    expect(proponer(400, "100.00", "20.00", "80.00")).toEqual(["10.00", "A_FAVOR"]);
    expect(proponer(400, "100.00", "40.00", "60.00")).toEqual(["0.00", "A_FAVOR"]);
  });
  it("al centavo, mitad hacia arriba", () => {
    expect(proponer(400, "0.05")).toEqual(["0.02", "A_FAVOR"]);
  });
});
