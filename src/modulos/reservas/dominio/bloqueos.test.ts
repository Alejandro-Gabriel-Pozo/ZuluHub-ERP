import { describe, expect, it } from "vitest";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  diasEntre,
  levantadoDesdeDe,
  MAXIMO_DE_NOCHES_DE_UN_BLOQUEO,
  nochesDelBloqueo,
  nochesEfectivas,
} from "./bloqueos";

const f = (t: string): FechaCivil => t as FechaCivil;
const HOY = f("2026-12-11");

describe("noches de un bloqueo", () => {
  it("cuenta las noches entre «desde» y «hasta»: la del día «hasta» no se bloquea", () => {
    expect(nochesDelBloqueo("2026-12-15", "2026-12-18", HOY)).toEqual({
      ok: true,
      valor: { desde: "2026-12-15", hasta: "2026-12-18", noches: 3 },
    });
    expect(nochesDelBloqueo("2026-12-11", "2026-12-12", HOY)).toMatchObject({ ok: true });
  });

  it("cruza meses, años y bisiestos", () => {
    expect(diasEntre(f("2026-12-30"), f("2027-01-02"))).toBe(3);
    expect(diasEntre(f("2028-02-28"), f("2028-03-01"))).toBe(2);
    expect(diasEntre(f("2027-02-28"), f("2027-03-01"))).toBe(1);
  });

  it("rechaza rangos sin noches, al revés o de más de 366 noches", () => {
    for (const [d, h] of [
      ["2026-12-15", "2026-12-15"],
      ["2026-12-18", "2026-12-15"],
      ["2026-12-15", "2028-01-01"],
    ] as const) {
      expect(nochesDelBloqueo(d, h, HOY), `${d} ${h}`).toEqual({
        ok: false,
        error: "RANGO_DE_NOCHES_INVALIDO",
      });
    }
    expect(nochesDelBloqueo("2026-12-15", "2027-12-16", HOY)).toMatchObject({ ok: true });
    expect(MAXIMO_DE_NOCHES_DE_UN_BLOQUEO).toBe(366);
  });

  it("no bloquea una noche que ya pasó, pero sí la de hoy", () => {
    expect(nochesDelBloqueo("2026-12-10", "2026-12-12", HOY)).toEqual({
      ok: false,
      error: "FECHA_EN_EL_PASADO",
    });
    expect(nochesDelBloqueo("2026-12-11", "2026-12-12", HOY)).toMatchObject({ ok: true });
  });

  it("rechaza lo que no es una fecha del módulo", () => {
    for (const malo of [
      undefined,
      null,
      20261215,
      "15/12/2026",
      "2026-02-30",
      "1999-12-31",
      "2201-01-01",
    ]) {
      expect(nochesDelBloqueo(malo, "2026-12-18", HOY), String(malo)).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
    }
    expect(nochesDelBloqueo("2026-12-15", "no", HOY)).toEqual({
      ok: false,
      error: "FECHA_INVALIDA",
    });
  });
});

describe("levantar un bloqueo desde hoy", () => {
  it("uno en curso se levanta desde hoy; uno futuro, desde su primera noche; uno terminado no tiene qué levantar", () => {
    expect(levantadoDesdeDe(HOY, f("2026-12-08"), f("2026-12-14"))).toBe("2026-12-11");
    expect(levantadoDesdeDe(HOY, f("2026-12-20"), f("2026-12-23"))).toBe("2026-12-20");
    expect(levantadoDesdeDe(HOY, f("2026-12-11"), f("2026-12-14"))).toBe("2026-12-11");
    expect(levantadoDesdeDe(HOY, f("2026-12-08"), f("2026-12-11"))).toBeNull();
    expect(levantadoDesdeDe(HOY, f("2026-12-01"), f("2026-12-05"))).toBeNull();
  });

  it("las noches efectivas son las anteriores al levantamiento; un bloqueo levantado antes de empezar no ocupa ninguna", () => {
    expect(nochesEfectivas(f("2026-12-08"), f("2026-12-14"), null)).toEqual({
      desde: "2026-12-08",
      hasta: "2026-12-14",
    });
    expect(nochesEfectivas(f("2026-12-08"), f("2026-12-14"), f("2026-12-11"))).toEqual({
      desde: "2026-12-08",
      hasta: "2026-12-11",
    });
    expect(nochesEfectivas(f("2026-12-20"), f("2026-12-23"), f("2026-12-20"))).toBeNull();
  });
});
