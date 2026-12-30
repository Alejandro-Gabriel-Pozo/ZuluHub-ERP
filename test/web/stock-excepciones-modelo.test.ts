import { describe, expect, it } from "vitest";
import {
  armarLasExcepciones,
  leerLasExcepciones,
  type ExcepcionesDeLaComposicion,
} from "../../apps/web/ui/plantillas/stock/excepciones/modelo-de-excepciones";

/** El modelo de vista de «Excepciones» (DEC-STK-025): la existencia como texto exacto con su signo, nombres que faltan como vacío, y el día de la dirección. Puro. */
const dato = (filas: ExcepcionesDeLaComposicion["filas"]): ExcepcionesDeLaComposicion => ({
  fecha: "2026-12-10",
  filas,
  platosCompartidos: [],
});
const armar = (d: ExcepcionesDeLaComposicion) =>
  armarLasExcepciones(d, (numero) => `Ticket N.º ${numero}`, true);

describe("armarLasExcepciones", () => {
  it("dado dos excepciones, cuando se arma, entonces conserva el orden, el día y la existencia exacta (sin pasar por Number)", () => {
    const vista = armar(
      dato([
        {
          movimientoId: "m1",
          nombre: "Papas",
          deposito: "Cocina",
          existenciaResultante: "-2.0000",
        },
        {
          movimientoId: "m1",
          nombre: "Queso",
          deposito: "Cámara",
          existenciaResultante: "-0.2500",
        },
      ]),
    );
    expect(vista.accion).toBe("/stock/excepciones");
    expect(vista.fecha).toBe("2026-12-10");
    expect(vista.filas.map((f) => [f.nombre, f.deposito, f.existencia])).toEqual([
      ["Papas", "Cocina", "-2"],
      ["Queso", "Cámara", "-0,25"],
    ]);
    // Dos excepciones del mismo movimiento no comparten clave de lista.
    expect(new Set(vista.filas.map((f) => f.id)).size).toBe(2);
  });

  it("dado un nombre o un depósito que ya no figuran, cuando se arma, entonces salen vacíos y no 'null'", () => {
    const [fila] = armar(
      dato([{ movimientoId: "m1", nombre: null, deposito: null, existenciaResultante: "-1.0000" }]),
    ).filas;
    expect(fila).toMatchObject({ nombre: "", deposito: "" });
  });

  it("dado un día sin excepciones, cuando se arma, entonces la lista queda vacía", () => {
    expect(armar(dato([])).filas).toEqual([]);
  });
});

describe("armarLasExcepciones: platos compartidos", () => {
  it("dado un plato de un ticket anulado, cuando se arma, entonces lleva su producto y el rótulo del ticket", () => {
    const vista = armar({
      ...dato([]),
      platosCompartidos: [{ id: "c:r", ticketId: "t1", numero: 12, producto: "Gaseosa" }],
    });
    expect(vista.platosCompartidos).toEqual([
      {
        id: "c:r",
        producto: "Gaseosa",
        ticket: "Ticket N.º 12",
        href: "/ventas/tickets-del-dia/t1",
      },
    ]);
  });

  it("dado quien no puede ver ventas, cuando se arma, entonces el ticket no lleva enlace", () => {
    const vista = armarLasExcepciones(
      {
        ...dato([]),
        platosCompartidos: [{ id: "c:r", ticketId: "t1", numero: 12, producto: "Gaseosa" }],
      },
      (numero) => `Ticket N.º ${numero}`,
      false,
    );
    expect(vista.platosCompartidos.map((p) => p.href)).toEqual([null]);
  });
});

describe("leerLasExcepciones", () => {
  it("toma la fecha de la dirección solo si es un texto no vacío; el resto lo valida el servidor", () => {
    expect(leerLasExcepciones({ fecha: "2026-12-01" })).toEqual({ fecha: "2026-12-01" });
    expect(leerLasExcepciones({ fecha: "" })).toEqual({});
    expect(leerLasExcepciones({ fecha: ["a", "b"] })).toEqual({});
    expect(leerLasExcepciones({ otra: "x" })).toEqual({});
  });
});
