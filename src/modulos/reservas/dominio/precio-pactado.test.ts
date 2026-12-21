import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  esCero,
  importeDeRenglon,
  importeInverso,
  laNocheSePuedePasar,
  nochesSinPrecio,
  renglonesFueraDeLasNoches,
  repartirElTotal,
} from "./precio-pactado";

const f = (t: string) => t as FechaCivil;
const TRES = [f("2027-01-10"), f("2027-01-11"), f("2027-01-12")];

describe("precio pactado: dominio", () => {
  it("las noches sin precio son las de [entrada, salida) que no tienen renglón, en orden", () => {
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-13"), [])).toEqual(TRES);
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-13"), ["2027-01-11", "2027-01-11"])).toEqual(
      [f("2027-01-10"), f("2027-01-12")],
    );
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-11"), ["2027-01-10"])).toEqual([]);
    expect(nochesSinPrecio(f("2027-01-10"), f("2027-01-10"), [])).toEqual([]);
  });

  it("queda fuera lo anterior a la entrada y desde el día de salida", () => {
    const renglones = ["2027-01-09", "2027-01-10", "2027-01-12", "2027-01-13"].map((noche) => ({
      noche,
    }));
    expect(renglonesFueraDeLasNoches(renglones, "2027-01-10", "2027-01-13")).toEqual([
      { noche: "2027-01-09" },
      { noche: "2027-01-13" },
    ]);
  });

  it("100,00 en 3 noches es 33,33 + 33,33 + 33,34: el resto va a la última", () => {
    expect(repartirElTotal("100", TRES, false)).toEqual({
      ok: true,
      valor: [
        { noche: TRES[0], importe: "33.33" },
        { noche: TRES[1], importe: "33.33" },
        { noche: TRES[2], importe: "33.34" },
      ],
    });
  });

  it("un total que deja una noche en cero exige motivo", () => {
    expect(repartirElTotal("0.02", TRES, false)).toEqual({
      ok: false,
      error: "CORTESIA_SIN_MOTIVO",
    });
    expect(repartirElTotal("0.02", TRES, true).ok).toBe(true);
    expect(repartirElTotal("0", TRES, false)).toEqual({ ok: false, error: "CORTESIA_SIN_MOTIVO" });
    expect(repartirElTotal("0.03", TRES, false).ok).toBe(true);
  });

  it("un total ausente, mal escrito, negativo o numérico se rechaza, y sin noches no se reparte", () => {
    for (const total of [null, undefined, "", "-1", "1,5", "1.234", 100]) {
      expect(repartirElTotal(total, TRES, true)).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    }
    expect(repartirElTotal("10", [], true)).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
  });

  it("el importe de un renglón sale canónico; en cero exige motivo", () => {
    expect(importeDeRenglon("0100.5", false)).toEqual({ ok: true, valor: "100.50" });
    expect(importeDeRenglon("0", false)).toEqual({ ok: false, error: "CORTESIA_SIN_MOTIVO" });
    expect(importeDeRenglon("0", true)).toEqual({ ok: true, valor: "0.00" });
    expect(importeDeRenglon(null, true)).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(importeDeRenglon("x", true)).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(esCero("0.00")).toBe(true);
    expect(esCero("0.01")).toBe(false);
  });

  it("se pasan las noches ya empezadas antes de hoy y la de la entrada: lo que una salida anticipada ya no saca", () => {
    expect(laNocheSePuedePasar("2027-01-10", "2027-01-10", "2027-01-10")).toBe(true);
    expect(laNocheSePuedePasar("2027-01-11", "2027-01-11", "2027-01-10")).toBe(false);
    expect(laNocheSePuedePasar("2027-01-11", "2027-01-12", "2027-01-10")).toBe(true);
    expect(laNocheSePuedePasar("2027-01-12", "2027-01-11", "2027-01-10")).toBe(false);
  });

  it("el inverso de un cargo es el mismo importe con el signo cambiado", () => {
    expect(importeInverso("33.34")).toBe("-33.34");
    expect(importeInverso("-33.34")).toBe("33.34");
    expect(importeInverso("0.00")).toBe("0.00");
  });
});
