import { describe, expect, it } from "vitest";
import { clasificarError, errorPublicoDe } from "../capacidades/experiencia/respuesta";
import { texto } from "../capacidades/vocabulario/vocabulario";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";
import { traducirErrorDeSalon } from "./errores-de-salon";

/** Previene: que quien no puede dar cortesías lea un rechazo que no dice qué permiso pedir, en el mostrador o en la mesa (DEC-PAN-138). */
describe("el rechazo de una cortesía nombra el permiso", () => {
  it.each([
    ["cobrar en el mostrador", traducirErrorDeCobrar],
    ["agregar en la mesa", traducirErrorDeSalon],
  ])("%s", (_nombre, traducir) => {
    const clasificado = clasificarError(traducir("SIN_PERMISO_DE_CORTESIA"));
    if (clasificado.tipo !== "PUBLICO") throw new Error("tiene que ser un error público");
    const error = errorPublicoDe(clasificado);
    expect(texto({}, error.clave, error.parametros)).toBe(
      "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Dar cortesías».",
    );
  });
});
