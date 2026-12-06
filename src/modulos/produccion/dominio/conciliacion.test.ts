import { describe, expect, it } from "vitest";
import {
  claveDelAjusteDeConciliacion,
  conciliar,
  detalleDelAjusteDeConciliacion,
} from "./conciliacion";

describe("conciliar (diferencia = teórico − contado)", () => {
  it("faltante: teórico 25, contado 8 ⇒ diferencia 17 y sale del stock", () => {
    expect(conciliar(250000n, 80000n)).toEqual({
      respuesta: "CONTADO",
      contado: 80000n,
      diferencia: 170000n,
      movimiento: "BAJA",
    });
  });
  it("el cero verificado es una cantidad: la diferencia es todo el teórico", () => {
    expect(conciliar(250000n, 0n)).toEqual({
      respuesta: "CONTADO",
      contado: 0n,
      diferencia: 250000n,
      movimiento: "BAJA",
    });
  });
  it("igual: diferencia 0 y sin movimiento", () => {
    expect(conciliar(250000n, 250000n)).toEqual({
      respuesta: "CONTADO",
      contado: 250000n,
      diferencia: 0n,
      movimiento: "NINGUNO",
    });
  });
  it("excedente: diferencia negativa y entra al stock", () => {
    expect(conciliar(250000n, 300000n)).toEqual({
      respuesta: "CONTADO",
      contado: 300000n,
      diferencia: -50000n,
      movimiento: "ALTA",
    });
  });
  it("«No sé»: sin número, sin diferencia (nula, no 0) y sin movimiento", () => {
    const r = conciliar(250000n, null);
    expect(r).toEqual({
      respuesta: "NO_SE",
      contado: null,
      diferencia: null,
      movimiento: "NINGUNO",
    });
    expect(r.diferencia).not.toBe(0n);
  });
  it("un teórico que no es mayor que cero o un contado negativo son defectos de quien llama", () => {
    expect(() => conciliar(0n, 1n)).toThrow(RangeError);
    expect(() => conciliar(-1n, null)).toThrow(RangeError);
    expect(() => conciliar(10n, -1n)).toThrow(RangeError);
  });
});

describe("el rótulo y la clave del ajuste", () => {
  it("el faltante se llama «Diferencia de la tanda» (nunca merma) y el excedente «Más de lo esperado»", () => {
    expect(detalleDelAjusteDeConciliacion("BAJA")).toBe("Diferencia de la tanda");
    expect(detalleDelAjusteDeConciliacion("ALTA")).toBe("Más de lo esperado");
    expect(detalleDelAjusteDeConciliacion("BAJA").toLowerCase()).not.toContain("merma");
  });
  it("la clave sale del id de la orden y cumple el patrón del libro", () => {
    const id = "6f1c2b8e-3a4d-4e5f-9a1b-2c3d4e5f6a7b";
    expect(claveDelAjusteDeConciliacion(id)).toBe(`conc-${id}`);
    expect(claveDelAjusteDeConciliacion(id)).toMatch(/^[A-Za-z0-9_-]{8,200}$/);
  });
});
