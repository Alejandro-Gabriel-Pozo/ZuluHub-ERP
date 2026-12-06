import { describe, expect, it } from "vitest";
import {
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
        {
          id: "p1",
          nombre: "Masa de medialuna",
          unidadId: "KILOGRAMO",
          unidadSimbolo: "kg",
          saldoTeorico: null,
        },
        { id: "p2", nombre: "Pan", unidadId: "UNIDAD", unidadSimbolo: "u", saldoTeorico: null },
      ]),
    ).toEqual([
      { valor: "p1", etiqueta: "Masa de medialuna (Kilogramo)", conciliacion: null },
      { valor: "p2", etiqueta: "Pan (Unidad)", conciliacion: null },
    ]);
  });

  it("una unidad que la pantalla no conoce se dice con el propio valor; sin productos, sin opciones", () => {
    expect(
      opcionesDeProducto([
        { id: "p1", nombre: "Salsa", unidadId: "BARRIL", unidadSimbolo: null, saldoTeorico: null },
      ]),
    ).toEqual([{ valor: "p1", etiqueta: "Salsa (BARRIL)", conciliacion: null }]);
    expect(opcionesDeProducto([])).toEqual([]);
  });
});

describe("la pregunta de conciliar al reponer", () => {
  it("con saldo teórico pregunta con el producto dicho y la unidad (su símbolo) aparte, para ponerla al lado del campo, y muestra lo que dicen los registros", () => {
    const [escabeche, pan] = opcionesDeProducto([
      {
        id: "p1",
        nombre: "Escabeche",
        unidadId: "GRAMO",
        unidadSimbolo: "g",
        saldoTeorico: "25.0000",
      },
      { id: "p2", nombre: "Pan", unidadId: "UNIDAD", unidadSimbolo: "u", saldoTeorico: "12.5000" },
    ]);
    expect(escabeche?.conciliacion).toEqual({
      pregunta: "¿Cuánto queda de Escabeche?",
      unidad: "g",
      saldoTeorico: "Según los registros, deberían quedar 25 g.",
    });
    expect(pan?.conciliacion).toMatchObject({
      pregunta: "¿Cuánto queda de Pan?",
      saldoTeorico: "Según los registros, deberían quedar 12,5 u.",
      unidad: "u",
    });
    // Sin poder leer el símbolo, solo el número.
    const [sinSimbolo] = opcionesDeProducto([
      { id: "p3", nombre: "Salsa", unidadId: "GRAMO", unidadSimbolo: null, saldoTeorico: "3.0000" },
    ]);
    expect(sinSimbolo?.conciliacion?.saldoTeorico).toBe("Según los registros, deberían quedar 3.");
    expect(sinSimbolo?.conciliacion?.unidad).toBe("");
  });

  it("sin saldo teórico no se pregunta", () => {
    const [sin] = opcionesDeProducto([
      { id: "p1", nombre: "Escabeche", unidadId: "GRAMO", unidadSimbolo: "g", saldoTeorico: null },
    ]);
    expect(sin?.conciliacion).toBeNull();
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
