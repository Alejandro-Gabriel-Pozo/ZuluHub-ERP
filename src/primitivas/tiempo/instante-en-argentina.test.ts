import { describe, expect, it } from "vitest";
import {
  diaEnArgentina,
  finDelDiaEnArgentina,
  inicioDelDiaEnArgentina,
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

describe("diaEnArgentina", () => {
  it("el borde de día se corta en hora de Argentina (UTC-3)", () => {
    // 23:30 del 30/11 en Argentina = 02:30 UTC del 01/12; 00:30 del 01/12 = 03:30 UTC.
    expect(diaEnArgentina(new Date("2026-12-01T02:30:00Z"))).toBe("2026-11-30");
    expect(diaEnArgentina(new Date("2026-12-01T03:30:00Z"))).toBe("2026-12-01");
  });
  it("cruza el año hacia atrás", () => {
    expect(diaEnArgentina(new Date("2026-01-01T02:59:59Z"))).toBe("2025-12-31");
  });
  it("un instante inválido se rechaza", () => {
    expect(() => diaEnArgentina(new Date("no es una fecha"))).toThrow(RangeError);
  });
});

describe("inicioDelDiaEnArgentina y finDelDiaEnArgentina", () => {
  it("el día de Argentina empieza a las 03:00 UTC y termina a las 03:00 UTC del siguiente", () => {
    expect(inicioDelDiaEnArgentina("2026-12-01").toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(finDelDiaEnArgentina("2026-12-01").toISOString()).toBe("2026-12-02T03:00:00.000Z");
  });
  it("fin de un día = inicio del siguiente, también en fin de mes y de año", () => {
    expect(finDelDiaEnArgentina("2026-12-31").getTime()).toBe(
      inicioDelDiaEnArgentina("2027-01-01").getTime(),
    );
  });
  it("una fecha que no es un día real da Invalid Date (no inventa un instante)", () => {
    expect(Number.isNaN(inicioDelDiaEnArgentina("2026-13-40").getTime())).toBe(true);
  });
});
