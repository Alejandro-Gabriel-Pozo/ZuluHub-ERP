import { describe, expect, it } from "vitest";
import {
  ErrorDeMigracion,
  PATRON_DEL_TOPE,
  estaFueraDelTope,
  validarElTope,
} from "./migraciones.ts";

/** El tope opcional `--hasta NNNN` del ejecutor de migraciones (la parte pura; el comportamiento contra una base real está en `test/integracion/migrar-base.test.ts`). */
describe("el tope de migraciones", () => {
  it("son exactamente cuatro dígitos", () => {
    for (const bueno of ["0000", "0144", "9999"])
      expect(PATRON_DEL_TOPE.test(bueno), bueno).toBe(true);
    for (const malo of [
      "",
      "14",
      "014",
      "01440",
      "01a4",
      " 0144",
      "0144\n",
      "0144 ",
      "-144",
      "0x14",
    ]) {
      expect(PATRON_DEL_TOPE.test(malo), JSON.stringify(malo)).toBe(false);
    }
  });

  it("sin tope no se valida nada y nada queda fuera", () => {
    expect(() => validarElTope(undefined, [])).not.toThrow();
    expect(estaFueraDelTope("0147_algo.sql", undefined)).toBe(false);
  });

  it("un tope bien escrito con al menos una migración de ese número o menor sirve (incluida la del número exacto)", () => {
    expect(() => validarElTope("0144", ["0001", "0144", "0147"])).not.toThrow();
    expect(() => validarElTope("0002", ["0001", "0144"])).not.toThrow();
    expect(() => validarElTope("0001", ["0001", "0144"])).not.toThrow();
  });

  it("un tope mal escrito o por debajo de todas las migraciones lanza un error de migración", () => {
    expect(() => validarElTope("14", ["0001"])).toThrow(ErrorDeMigracion);
    expect(() => validarElTope("14", ["0001"])).toThrow("cuatro dígitos");
    expect(() => validarElTope("0000", ["0001", "0002"])).toThrow(ErrorDeMigracion);
    expect(() => validarElTope("0000", ["0001", "0002"])).toThrow(
      "es menor que todas las migraciones",
    );
    expect(() => validarElTope("0144", [])).toThrow(ErrorDeMigracion);
  });

  it("fuera del tope es solo lo de número MAYOR: el número del tope entra", () => {
    expect(estaFueraDelTope("0144_algo.sql", "0144")).toBe(false);
    expect(estaFueraDelTope("0143_algo.sql", "0144")).toBe(false);
    expect(estaFueraDelTope("0145_algo.sql", "0144")).toBe(true);
    expect(estaFueraDelTope("0999_algo.sql", "0144")).toBe(true);
  });
});
