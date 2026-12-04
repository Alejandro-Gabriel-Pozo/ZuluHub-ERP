import { describe, expect, it } from "vitest";
import { DIAS_MAXIMOS_DEL_PERIODO, periodoDeRetenciones } from "./periodo-de-retenciones";

// 15/10/2026 12:00 en Argentina.
const AHORA = new Date("2026-10-15T15:00:00Z");

describe("periodoDeRetenciones", () => {
  it("sin filtro es el mes en curso (en hora de Argentina)", () => {
    expect(periodoDeRetenciones({}, AHORA)).toEqual({
      ok: true,
      valor: { desde: "2026-10-01", hasta: "2026-10-31" },
    });
    // A las 00:30 del 1/11 en Argentina ya es noviembre; a las 23:30 del 31/10 todavía octubre.
    expect(periodoDeRetenciones({}, new Date("2026-11-01T03:30:00Z"))).toMatchObject({
      valor: { desde: "2026-11-01", hasta: "2026-11-30" },
    });
    expect(periodoDeRetenciones({}, new Date("2026-11-01T02:30:00Z"))).toMatchObject({
      valor: { desde: "2026-10-01", hasta: "2026-10-31" },
    });
  });

  it("con uno solo de los dos, el otro sale del mes de ese", () => {
    expect(periodoDeRetenciones({ desde: "2026-09-10" }, AHORA)).toMatchObject({
      valor: { desde: "2026-09-10", hasta: "2026-09-30" },
    });
    expect(periodoDeRetenciones({ hasta: "2026-02-10" }, AHORA)).toMatchObject({
      valor: { desde: "2026-02-01", hasta: "2026-02-10" },
    });
    expect(periodoDeRetenciones({ desde: "2026-01-01", hasta: "2026-03-31" }, AHORA)).toMatchObject(
      {
        valor: { desde: "2026-01-01", hasta: "2026-03-31" },
      },
    );
  });

  it("rechaza fechas inválidas, rangos dados vuelta y de más de 366 días (inclusive)", () => {
    for (const f of [
      { desde: "2026-13-01" },
      { hasta: "ayer" },
      { desde: "2026-10-10", hasta: "2026-10-09" },
      { desde: "2025-01-01", hasta: "2026-01-02" },
    ]) {
      expect(periodoDeRetenciones(f, AHORA)).toEqual({ ok: false, error: "PERIODO_INVALIDO" });
    }
    expect(DIAS_MAXIMOS_DEL_PERIODO).toBe(366);
    expect(periodoDeRetenciones({ desde: "2024-01-01", hasta: "2024-12-31" }, AHORA).ok).toBe(true);
    expect(periodoDeRetenciones({ desde: "2025-01-01", hasta: "2026-01-01" }, AHORA).ok).toBe(true);
    expect(periodoDeRetenciones({ desde: "2025-01-01", hasta: "2025-12-31" }, AHORA).ok).toBe(true);
  });
});
