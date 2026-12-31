import { describe, expect, it } from "vitest";
import { esLaMismaPersona, type TitularDeHabitacion } from "./misma-persona";

/** Previene: atarle a una habitación la ficha de otra persona, que después no se puede cambiar. */
const de = (titular: string, documentoNumero: string | null = null): TitularDeHabitacion => ({
  titular,
  documentoTipo: documentoNumero === null ? null : "DNI",
  documentoNumero,
});

describe("la misma persona en dos habitaciones", () => {
  it("con documento en las dos, decide el documento y no el nombre", () => {
    expect(esLaMismaPersona(de("Juan Uno", "30555001"), de("J. Uno", "30.555.001"))).toBe(true);
    expect(esLaMismaPersona(de("Juan Uno", "30555001"), de("Juan Uno", "30555002"))).toBe(false);
  });
  it("sin documento en alguna, el nombre exacto sin tildes, mayúsculas ni espacios de más", () => {
    expect(esLaMismaPersona(de("José  Pérez"), de(" jose perez ", "30555001"))).toBe(true);
    expect(esLaMismaPersona(de("Juan Uno"), de("Maria Dos"))).toBe(false);
    expect(esLaMismaPersona(de("Juan Uno"), de("Juan Unos"))).toBe(false);
  });
});
