import { describe, expect, it } from "vitest";
import { esErrorDePersistencia, type ErrorDePersistencia } from "./transacciones";

/** Uno de cada `tipo`: el `Record` obliga a que estén todos (si la unión suma uno, esto no compila). */
const UNO_DE_CADA_UNO: {
  [T in ErrorDePersistencia["tipo"]]: Extract<ErrorDePersistencia, { tipo: T }>;
} = {
  Unicidad: { tipo: "Unicidad", restriccion: "x" },
  Superposicion: { tipo: "Superposicion", restriccion: null },
  Referencia: { tipo: "Referencia", restriccion: null },
  Check: { tipo: "Check", restriccion: null },
  AccesoDenegado: { tipo: "AccesoDenegado" },
  ConcurrenciaAgotada: { tipo: "ConcurrenciaAgotada" },
  Inesperado: { tipo: "Inesperado", sqlstate: null, mensaje: "x" },
};

describe("esErrorDePersistencia: lista cerrada de tipos", () => {
  it.each(Object.values(UNO_DE_CADA_UNO))("reconoce $tipo", (error) => {
    expect(esErrorDePersistencia(error)).toBe(true);
  });

  it.each([
    ["un tipo desconocido", { tipo: "PAGINA_VENCIDA" }],
    ["un tipo que no es texto", { tipo: 7 }],
    ["un tipo de otra caja", { tipo: "unicidad" }],
    ["un nombre heredado del prototipo", { tipo: "toString" }],
    ["otro heredado", { tipo: "__proto__" }],
  ])("no reconoce %s", (_caso, error) => {
    expect(esErrorDePersistencia(error)).toBe(false);
  });

  it("no reconoce lo que no es un objeto con `tipo`, y `null` no lanza", () => {
    for (const error of [null, undefined, "SIN_PERMISO", 42, new Error("boom")]) {
      expect(esErrorDePersistencia(error)).toBe(false);
    }
    expect(esErrorDePersistencia({ codigo: "EMPRESA_NO_OPERA" })).toBe(false);
  });
});
