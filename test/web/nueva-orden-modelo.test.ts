import { describe, expect, it } from "vitest";
import {
  enPlural,
  opcionesDeProducto,
  textosDeNuevaOrden,
} from "../../apps/web/ui/plantillas/produccion/modelo-de-nueva-orden";
import { RUTA_DE_NUEVA_ORDEN } from "../../apps/web/ui/plantillas/produccion/filtros-de-ordenes";

/**
 * El modelo de vista de «Nueva orden»: las opciones de producto (nombre y unidad con su texto aprobado; una unidad que la pantalla no conoce se dice con el propio valor) y los textos del catálogo
 * (ninguno nuevo). Puro: sin React ni servidor.
 */
describe("opcionesDeProducto", () => {
  it("una opción por producto, con su unidad entre paréntesis, en el orden del servidor", () => {
    expect(
      opcionesDeProducto([
        { id: "p1", nombre: "Masa de medialuna", unidadId: "KILOGRAMO", saldoTeorico: null },
        { id: "p2", nombre: "Pan", unidadId: "UNIDAD", saldoTeorico: null },
      ]),
    ).toEqual([
      { valor: "p1", etiqueta: "Masa de medialuna (Kilogramo)", conciliacion: null },
      { valor: "p2", etiqueta: "Pan (Unidad)", conciliacion: null },
    ]);
  });

  it("una unidad que la pantalla no conoce se dice con el propio valor; sin productos, sin opciones", () => {
    expect(
      opcionesDeProducto([{ id: "p1", nombre: "Salsa", unidadId: "BARRIL", saldoTeorico: null }]),
    ).toEqual([{ valor: "p1", etiqueta: "Salsa (BARRIL)", conciliacion: null }]);
    expect(opcionesDeProducto([])).toEqual([]);
  });
});

describe("la pregunta de conciliar al reponer", () => {
  it("con saldo teórico pregunta con el producto y la unidad del producto dichos, y muestra lo que dicen los registros", () => {
    const [escabeche, pan] = opcionesDeProducto([
      { id: "p1", nombre: "Escabeche", unidadId: "GRAMO", saldoTeorico: "25.0000" },
      { id: "p2", nombre: "Pan", unidadId: "UNIDAD", saldoTeorico: "12.5000" },
    ]);
    expect(escabeche?.conciliacion).toEqual({
      pregunta: "Antes de elaborar una nueva tanda, ¿cuántos gramos de Escabeche quedan?",
      saldoTeorico: "Según los registros, deberían quedar 25 Gramo.",
    });
    expect(pan?.conciliacion?.pregunta).toBe(
      "Antes de elaborar una nueva tanda, ¿cuántos unidades de Pan quedan?",
    );
  });

  it("sin saldo teórico no se pregunta", () => {
    const [sin] = opcionesDeProducto([
      { id: "p1", nombre: "Escabeche", unidadId: "GRAMO", saldoTeorico: null },
    ]);
    expect(sin?.conciliacion).toBeNull();
  });

  it("el plural de las unidades de stock es regular: vocal, «s»; consonante, «es»", () => {
    expect(enPlural("Gramo")).toBe("gramos");
    expect(enPlural("Kilogramo")).toBe("kilogramos");
    expect(enPlural("Unidad")).toBe("unidades");
    expect(enPlural("Litro")).toBe("litros");
    expect(enPlural("Metro cúbico")).toBe("metros cúbicos");
  });
});

describe("textosDeNuevaOrden", () => {
  it("usa solo los textos ya aprobados del catálogo", () => {
    expect(textosDeNuevaOrden()).toEqual({
      producto: "Producto",
      cantidad: "Cantidad a producir",
      // El mismo «Vence» ya aprobado del cierre (no hay texto nuevo).
      vence: "Vence",
      abrir: "Abrir orden",
      producirIgual: "Producir igual",
      cancelar: "Cancelar",
      noSe: "No sé",
    });
  });
});

describe("la dirección de «Nueva orden»", () => {
  it("cuelga de la lista de producción", () => {
    expect(RUTA_DE_NUEVA_ORDEN).toBe("/catalogo/produccion/nueva");
  });
});
