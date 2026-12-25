import { describe, expect, it } from "vitest";
import { fechaDeNegocio } from "../../src/primitivas/tiempo/fecha-de-negocio";
import { corteDelRecorrido } from "../recorrido/apoyo/corte-de-jornada";

/** La regla que evita que un recorrido falle por la hora en que corre (ver `corte-de-jornada.ts`). */
const ZONA = "America/Argentina/Buenos_Aires";
const DOS_HORAS = 2 * 3_600_000;

const jornada = (instante: Date, corte: string): string => {
  const r = fechaDeNegocio(instante, ZONA, corte);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe("el corte de la jornada de los recorridos", () => {
  it("arranque a la hora que arranque, la jornada es la del día y no cambia en las dos horas siguientes", () => {
    const medianoche = Date.parse("2026-12-22T00:00:00-03:00");
    for (let minuto = 0; minuto < 24 * 60; minuto += 1) {
      const inicio = new Date(medianoche + minuto * 60_000);
      const corte = corteDelRecorrido(inicio);
      expect(jornada(inicio, corte)).toBe(jornada(inicio, "00:00"));
      expect(jornada(new Date(inicio.getTime() + DOS_HORAS - 1), corte)).toBe(
        jornada(inicio, corte),
      );
    }
  });

  it("solo cambia el corte desde las 22:00", () => {
    expect(corteDelRecorrido(new Date("2026-12-22T21:59:59-03:00"))).toBe("00:00");
    expect(corteDelRecorrido(new Date("2026-12-22T22:00:00-03:00"))).toBe("12:00");
    expect(corteDelRecorrido(new Date("2026-12-22T23:59:59-03:00"))).toBe("12:00");
    expect(corteDelRecorrido(new Date("2026-12-23T00:00:00-03:00"))).toBe("00:00");
  });
});
