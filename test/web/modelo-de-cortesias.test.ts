import { describe, expect, it } from "vitest";
import { armarLasCortesias } from "../../apps/web/ui/plantillas/reservas/modelo-de-cortesias";

describe("modelo de «Cortesías»", () => {
  const PERIODO = { desde: "2026-12-01", hasta: "2026-12-23" };

  it("una fila por jornada y persona, con la fecha, el nombre y las noches en los textos de siempre", () => {
    const v = armarLasCortesias({
      ...PERIODO,
      filas: [
        { dia: "2026-12-02", persona: "ana@hotel.com", noches: 1 },
        { dia: "2026-12-03", persona: null, noches: 3 },
      ],
    });
    expect(v.titulo).toBe("Cortesías");
    expect(v.vacio).toBeNull();
    expect(v.filtros).toEqual({
      accion: "/reservas/cortesias",
      periodo: PERIODO,
      textos: { desde: "Desde", hasta: "Hasta", aplicar: "Aplicar filtros" },
    });
    expect(v.columnas).toEqual({ fecha: "Fecha", persona: "Persona", cortesias: "Cortesías" });
    expect(v.filas.map(({ fecha, persona, noches }) => [fecha, persona, noches])).toEqual([
      ["02/12/2026", "ana@hotel.com", "1 noche"],
      ["03/12/2026", "No disponible", "3 noches"],
    ]);
    expect(new Set(v.filas.map((f) => f.clave)).size).toBe(2);
  });

  it("sin filas, «Sin resultados»", () => {
    expect(armarLasCortesias({ ...PERIODO, filas: [] }).vacio).toBe("Sin resultados");
  });
});
