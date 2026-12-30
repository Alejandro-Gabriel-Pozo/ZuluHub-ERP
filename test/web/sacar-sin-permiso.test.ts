import { describe, expect, it } from "vitest";
import { traducirErrorDeSalon } from "../../src/composicion/errores-de-salon";

/** DEC-CAJ-181: el rechazo por permiso tiene que llegar como tal a la pantalla, para que se pueda nombrar cuál pedir (DEC-PAN-138). */
describe("sacar de una cuenta mostrada sin permiso", () => {
  it("la traducción del salón no lo convierte en el genérico", () => {
    expect(traducirErrorDeSalon("SIN_PERMISO")).toBe("SIN_PERMISO");
  });
});
