import { describe, expect, it } from "vitest";
import { leerPeriodo, periodoDeLaFecha, validarElPeriodoDelComprobante } from "./periodo";

/** Un instante en UTC: 2026-12-04 15:00 UTC es el 4 de diciembre en Argentina. */
const EN = (iso: string): Date => new Date(iso);

describe("leerPeriodo", () => {
  it("AAAA-MM pasa al primer día del mes; ausente, null o vacío es null", () => {
    expect(leerPeriodo("2026-12")).toBe("2026-12-01");
    expect(leerPeriodo("2026-01")).toBe("2026-01-01");
    for (const vacio of [undefined, null, ""]) expect(leerPeriodo(vacio)).toBeNull();
  });

  it("todo lo demás es inválido (undefined): mes 00 o 13, con día, sin cero, texto suelto, número", () => {
    for (const malo of [
      "2026-00",
      "2026-13",
      "2026-12-01",
      "2026-1",
      "26-12",
      "diciembre",
      " 2026-12",
      202612,
      {},
      [],
      true,
    ]) {
      expect(leerPeriodo(malo)).toBeUndefined();
    }
  });
});

describe("periodoDeLaFecha", () => {
  it("es el primer día del mes de la fecha", () => {
    expect(periodoDeLaFecha("2026-02-28")).toBe("2026-02-01");
    expect(periodoDeLaFecha("2027-01-01")).toBe("2027-01-01");
  });
});

describe("validarElPeriodoDelComprobante", () => {
  const ahora = EN("2026-12-04T15:00:00Z");

  it("sin período informado no hay nada que validar", () => {
    expect(validarElPeriodoDelComprobante(undefined, "2026-10-10", ahora)).toEqual({
      ok: true,
      valor: null,
    });
  });

  it("acepta del mes de la fecha hasta el mes actual, ambos inclusive", () => {
    for (const periodo of ["2026-10-01", "2026-11-01", "2026-12-01"]) {
      expect(validarElPeriodoDelComprobante(periodo, "2026-10-10", ahora).ok).toBe(true);
    }
  });

  it("rechaza un período anterior al mes de la fecha del comprobante", () => {
    expect(validarElPeriodoDelComprobante("2026-09-01", "2026-10-10", ahora)).toEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
  });

  it("rechaza un período posterior al mes actual", () => {
    expect(validarElPeriodoDelComprobante("2027-01-01", "2026-10-10", ahora)).toEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
  });

  it("cruce de año: una factura de diciembre cargada en enero admite enero, no febrero", () => {
    const enero = EN("2027-01-10T15:00:00Z");
    expect(validarElPeriodoDelComprobante("2027-01-01", "2026-12-20", enero).ok).toBe(true);
    expect(validarElPeriodoDelComprobante("2026-12-01", "2026-12-20", enero).ok).toBe(true);
    expect(validarElPeriodoDelComprobante("2027-02-01", "2026-12-20", enero).ok).toBe(false);
  });

  it("el mes actual es el de Argentina (UTC-3): el 1/1 a las 01:00 UTC todavía es diciembre allá", () => {
    const todaviaDiciembre = EN("2027-01-01T01:00:00Z");
    expect(validarElPeriodoDelComprobante("2026-12-01", "2026-12-10", todaviaDiciembre).ok).toBe(
      true,
    );
    expect(validarElPeriodoDelComprobante("2027-01-01", "2026-12-10", todaviaDiciembre).ok).toBe(
      false,
    );
    const yaEnero = EN("2027-01-01T03:00:00Z");
    expect(validarElPeriodoDelComprobante("2027-01-01", "2026-12-10", yaEnero).ok).toBe(true);
  });

  it("un instante inválido cierra (no hay «hoy» que comparar)", () => {
    expect(
      validarElPeriodoDelComprobante("2026-12-01", "2026-12-10", new Date(Number.NaN)),
    ).toEqual({ ok: false, error: "PERIODO_INVALIDO" });
  });
});
