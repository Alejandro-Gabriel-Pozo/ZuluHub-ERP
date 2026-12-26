import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { anulacionSegunNotas } from "./anulacion-con-notas";

const de = (t: string) => importeDesdeTexto(ARS, t);

describe("qué hace la anulación según lo que cancelaron las notas de crédito", () => {
  it("sin notas en la cuenta, se anula como siempre", () => {
    expect(anulacionSegunNotas(de("0.00"), de("1000.00"))).toBe("SIN_NOTAS");
    expect(anulacionSegunNotas(de("0.00"), de("0.00"))).toBe("SIN_NOTAS");
  });
  it("si cubren justo o de más lo que habría que deshacer, no se revierte otra vez", () => {
    expect(anulacionSegunNotas(de("1000.00"), de("1000.00"))).toBe("YA_CANCELADA");
    expect(anulacionSegunNotas(de("600.00"), de("599.99"))).toBe("YA_CANCELADA");
    expect(anulacionSegunNotas(de("0.01"), de("0.00"))).toBe("YA_CANCELADA");
  });
  it("si cubren solo una parte, no se anula", () => {
    expect(anulacionSegunNotas(de("999.99"), de("1000.00"))).toBe("PARCIAL");
    expect(anulacionSegunNotas(de("0.01"), de("1000.00"))).toBe("PARCIAL");
  });
});
