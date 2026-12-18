import { describe, expect, it } from "vitest";
import {
  DESFASE_DE_ARGENTINA_EN_MS,
  diaCivilEnArgentina,
  instanteIsoEnArgentina,
} from "./instante-en-argentina";

describe("instanteIsoEnArgentina", () => {
  it("resta tres horas y rotula el desfase", () => {
    expect(instanteIsoEnArgentina(new Date("2026-11-25T21:14:05.999Z"))).toBe(
      "2026-11-25T18:14:05-03:00",
    );
  });
  it("cruza el día hacia atrás: a las 01:00 UTC todavía es el día anterior en Argentina", () => {
    expect(instanteIsoEnArgentina(new Date("2026-01-01T01:00:00Z"))).toBe(
      "2025-12-31T22:00:00-03:00",
    );
  });
  it("una fecha inválida se rechaza (no se escribe un instante inventado)", () => {
    expect(() => instanteIsoEnArgentina(new Date("no es una fecha"))).toThrow(RangeError);
  });
});

describe("diaCivilEnArgentina", () => {
  it("el día de Argentina, no el de UTC (corte 00:00 de Argentina = 03:00 UTC)", () => {
    expect(diaCivilEnArgentina(new Date("2026-12-01T02:59:59.999Z"))).toBe("2026-11-30");
    expect(diaCivilEnArgentina(new Date("2026-12-01T03:00:00.000Z"))).toBe("2026-12-01");
    expect(diaCivilEnArgentina(new Date("2026-12-31T23:30:00-03:00"))).toBe("2026-12-31");
  });

  it("un instante inválido lanza RangeError (como instanteIsoEnArgentina)", () => {
    expect(() => diaCivilEnArgentina(new Date(Number.NaN))).toThrow(RangeError);
  });

  it("el desfase es de tres horas", () => {
    expect(DESFASE_DE_ARGENTINA_EN_MS).toBe(10_800_000);
  });
});
