import { describe, expect, it } from "vitest";
import {
  armarLasOpcionesDeAltaRapida,
  CLASES_DE_LA_COCINA,
} from "../../apps/web/ui/plantillas/catalogo/modelo-de-alta-rapida";
import { UNIDADES } from "../../src/primitivas/unidades/unidades";

/**
 * Lo que ofrece el alta rápida de la cocina (DEC-PRO-011 y DEC-PRO-013), compartido por «Nuevo producto» de la hoja y la carga rápida: las tres clases con su texto y en orden, cada unidad con su nombre
 * y los valores de partida («Materia prima» y «Unidad»). El servidor decide qué es válido; esto solo ofrece.
 */
describe("armarLasOpcionesDeAltaRapida", () => {
  const o = armarLasOpcionesDeAltaRapida();

  it("ofrece Materia prima, Elaborado y Reventa, con su texto y en ese orden; parte de Materia prima", () => {
    expect(CLASES_DE_LA_COCINA.map((c) => c.clase)).toEqual([
      "MATERIA_PRIMA",
      "ELABORADO",
      "REVENTA",
    ]);
    expect(o.clases).toEqual([
      { valor: "MATERIA_PRIMA", etiqueta: "Materia prima" },
      { valor: "ELABORADO", etiqueta: "Elaborado" },
      { valor: "REVENTA", etiqueta: "Reventa" },
    ]);
    expect(o.claseInicial).toBe("MATERIA_PRIMA");
  });

  it("ofrece cada unidad de medida con su nombre; parte de «Unidad»", () => {
    expect(o.unidades.map((u) => u.valor)).toEqual(Object.keys(UNIDADES));
    expect(o.unidades).toContainEqual({ valor: "KILOGRAMO", etiqueta: "Kilogramo" });
    expect(o.unidades).toContainEqual({ valor: "LITRO", etiqueta: "Litro" });
    for (const u of o.unidades) expect(u.etiqueta.trim().length).toBeGreaterThan(0);
    expect(o.unidadInicial).toBe("UNIDAD");
    expect(o.unidades).toContainEqual({ valor: "UNIDAD", etiqueta: "Unidad" });
  });

  it("la clase y la unidad de partida están entre las ofrecidas", () => {
    expect(o.clases.map((c) => c.valor)).toContain(o.claseInicial);
    expect(o.unidades.map((u) => u.valor)).toContain(o.unidadInicial);
  });
});
