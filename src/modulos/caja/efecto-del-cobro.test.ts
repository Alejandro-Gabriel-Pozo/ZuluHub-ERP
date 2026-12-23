import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../../primitivas/dinero/importe";
import { ARS } from "../../primitivas/dinero/moneda";
import { efectoDelCobro } from "./efecto-del-cobro";

/** Cuándo la plata de un cobro sigue ahí. Previene: mover de medio en la conciliación plata anulada o devuelta. */
const pesos = (monto: string) => importeDesdeTexto(ARS, monto);
const efecto = (devuelto: string, anulado = false, cobrado = "2500.00") =>
  efectoDelCobro({ anulado, devueltoDelOrigen: pesos(devuelto), cobradoDelOrigen: pesos(cobrado) });

describe("efecto de un cobro", () => {
  it("sin anulación ni devolución sigue vigente", () => {
    expect(efecto("0.00")).toBe("VIGENTE");
  });

  it("anulado queda sin efecto, haya o no devolución", () => {
    expect(efecto("0.00", true)).toBe("SIN_EFECTO");
    expect(efecto("500.00", true)).toBe("SIN_EFECTO");
  });

  it("devuelto en parte: con devolución, desde un centavo hasta uno menos de lo cobrado", () => {
    expect(efecto("0.01")).toBe("CON_DEVOLUCION");
    expect(efecto("2499.99")).toBe("CON_DEVOLUCION");
  });

  it("devuelto todo (o más): sin efecto", () => {
    expect(efecto("2500.00")).toBe("SIN_EFECTO");
    expect(efecto("2500.01")).toBe("SIN_EFECTO");
  });
});
