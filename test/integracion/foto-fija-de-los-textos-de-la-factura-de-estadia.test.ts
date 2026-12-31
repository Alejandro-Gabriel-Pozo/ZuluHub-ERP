import { describe, expect, it } from "vitest";
import {
  descripcionDePenalidad,
  descripcionDeSena,
} from "../../src/modulos/fiscal/dominio/anticipo";
import {
  renglonesDeAlojamiento,
  type NocheDeAlojamiento,
} from "../../src/modulos/fiscal/dominio/renglones-de-alojamiento";
import { renglonesDeLaFactura } from "../../src/modulos/ventas/dominio/renglones-de-la-factura";
import { cantidadATexto } from "../../src/primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { precioUnitarioATexto } from "../../src/primitivas/dinero/precio-unitario";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";

/**
 * FOTO FIJA DE LOS TEXTOS DE LA FACTURA DEL HOTEL (dueño, 31/12/2026): los renglones escritos LITERAL, para que mover las frases fuera del módulo fiscal no cambie ni una letra sin que esta
 * prueba falle. Sin base. Lo emitido e impreso está en `foto-fija-de-la-factura-de-estadia.test.ts`. Si falla, el cambio es de negocio: se pregunta antes de tocar lo esperado.
 */

const fecha = (texto: string) => {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe("foto fija: los textos de la factura de alojamiento", () => {
  const noche = (habitacionId: string, dia: string, noDormida = false): NocheDeAlojamiento => ({
    habitacionId,
    noche: fecha(dia),
    tipoVendido: "Doble superior con vista al lago",
    tipoDeLaHabitacion: null,
    tipoElegido: null,
    conceptos: [
      {
        nombre: "Alojamiento",
        importe: importeDesdeTexto(ARS, "1000.00"),
        alicuota: "21",
        incluido: false,
      },
      { nombre: "Cena", importe: importeDesdeTexto(ARS, "0.00"), alicuota: "21", incluido: true },
      {
        nombre: "Desayuno",
        importe: importeDesdeTexto(ARS, "0.00"),
        alicuota: "21",
        incluido: true,
      },
    ],
    noDormida,
    precioDeLista: null,
  });

  it("dos habitaciones, con incluidos, nombre acortado y una noche reservada y no utilizada", () => {
    const r = renglonesDeAlojamiento(
      [
        noche("a", "2026-12-24"),
        noche("b", "2026-12-24"),
        noche("a", "2026-12-25"),
        noche("b", "2026-12-25"),
        noche("a", "2026-12-26", true),
      ],
      {
        mostrarDescuento: false,
        nombresEnEstaFactura: new Map([["Doble superior con vista al lago", "Doble lago"]]),
      },
    );
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(
      r.valor.renglones.map((x) => ({
        descripcion: x.descripcion,
        cantidad: cantidadATexto(x.cantidad),
        precio: precioUnitarioATexto(x.precioUnitario),
        alicuota: x.alicuota,
      })),
    ).toEqual([
      {
        descripcion:
          "Noche de alojamiento, 2 habitaciones tipo Doble lago, del 24/12 al 26/12/2026, con desayuno y cena",
        cantidad: "4.0000",
        precio: "1000.000000",
        alicuota: "21",
      },
      {
        descripcion:
          "Noche reservada y no utilizada, 1 habitación tipo Doble lago, del 26/12 al 27/12/2026",
        cantidad: "1.0000",
        precio: "1000.000000",
        alicuota: "21",
      },
    ]);
    expect(importeATexto(r.valor.total)).toBe("5000.00");
  });

  it("seña y penalidad por cancelación", () => {
    const desde = fecha("2026-12-24");
    const hasta = fecha("2026-12-26");
    expect(descripcionDeSena(desde, hasta)).toBe("Seña de la estadía del 24/12 al 26/12/2026");
    expect(descripcionDePenalidad(desde, hasta)).toBe(
      "Penalidad por cancelación de la estadía del 24/12 al 26/12/2026",
    );
    // Entre dos años salen las dos fechas completas.
    expect(descripcionDeSena(fecha("2026-12-31"), fecha("2027-01-02"))).toBe(
      "Seña de la estadía del 31/12/2026 al 02/01/2027",
    );
  });

  it("ventas junta las noches de igual descripción y reconoce como distinta una promoción solo por su descripción", () => {
    const linea = (descripcion: string) => ({
      descripcion,
      varianteNombre: null,
      opciones: [],
      unidadDeVenta: "UNIDAD",
      unidadSimbolo: "u",
      cantidad: "1.0000",
      precioUnitario: "1000.000000",
      alicuota: "21",
      codigo: null,
      periodo: { desde: fecha("2026-12-24"), hasta: fecha("2026-12-25") },
    });
    const salida = renglonesDeLaFactura(
      [
        linea("Noche"),
        linea("Promo «2x1», 1 habitación, del 24/12 al 25/12/2026"),
        linea("Noche"),
        linea("Promo «2x1», 1 habitación, del 25/12 al 26/12/2026"),
      ] as never,
      200,
    );
    expect(salida.map((r) => [r.descripcion, r.cantidad])).toEqual([
      ["Noche", "2.0000"],
      ["Promo «2x1», 1 habitación, del 24/12 al 25/12/2026", "1.0000"],
      ["Promo «2x1», 1 habitación, del 25/12 al 26/12/2026", "1.0000"],
    ]);
  });
});
