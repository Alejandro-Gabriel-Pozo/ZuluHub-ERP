import { describe, expect, it } from "vitest";
import {
  importeEscrito,
  nombreDeLaLinea,
  sePuedeDevolver,
  type HojaDeDevolver,
} from "./modelo-de-devolver";

const HOJA: HojaDeDevolver = {
  cobranzaId: "b1",
  medios: [],
  resto: null,
  caja: null,
  lineas: [],
  yaDevuelto: { moneda: "ARS", monto: "0.00" },
  quedaPorDevolver: { moneda: "ARS", monto: "0.00" },
  devoluciones: [],
};

describe("modelo de devolver", () => {
  it("el nombre de la línea: el propio del medio o el de su tipo, con la cuenta si la tiene", () => {
    expect(nombreDeLaLinea({ medioTipo: "EFECTIVO", medioNombre: null, cuentaNombre: null })).toBe(
      "Efectivo",
    );
    expect(
      nombreDeLaLinea({
        medioTipo: "TRANSFERENCIA",
        medioNombre: "Transfe",
        cuentaNombre: "Banco Río",
      }),
    ).toBe("Transfe · Banco Río");
  });

  it("un importe se manda si es de forma válida y mayor que cero; vacío o cero no se devuelve", () => {
    expect(importeEscrito("1500.00")).toBe(true);
    expect(importeEscrito("0.01")).toBe(true);
    for (const x of ["", "0", "0.00", "-1.00", "abc", "1,5"]) expect(importeEscrito(x)).toBe(false);
  });

  it("«Devolver» se ofrece solo en un ticket cobrado, con su cobranza y la hoja leída", () => {
    expect(sePuedeDevolver("COBRADO", "b1", HOJA)).toBe(true);
    expect(sePuedeDevolver("ANULADO", "b1", HOJA)).toBe(false);
    expect(sePuedeDevolver("CORTESIA", "b1", HOJA)).toBe(false);
    expect(sePuedeDevolver("EMITIDO", "b1", HOJA)).toBe(false);
    expect(sePuedeDevolver("COBRADO", null, HOJA)).toBe(false);
    expect(sePuedeDevolver("COBRADO", "b1", null)).toBe(false);
  });
});
