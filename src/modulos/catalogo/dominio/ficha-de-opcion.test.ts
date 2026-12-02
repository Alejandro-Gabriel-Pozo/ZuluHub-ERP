import { describe, expect, it } from "vitest";
import {
  laFichaCorrespondeALaOpcion,
  validarDescripcionDeOpcion,
  validarFichaDeOpcion,
} from "./ficha-de-opcion";

describe("validar una ficha de opción", () => {
  it("normaliza y arma las claves del grupo y del nombre", () => {
    expect(
      validarFichaDeOpcion({ grupo: " Salsa ", nombre: "Rosa", descripcion: "Tomate y crema" }),
    ).toEqual({
      ok: true,
      valor: {
        grupoClave: "salsa",
        nombre: "Rosa",
        nombreClave: "rosa",
        descripcion: "Tomate y crema",
      },
    });
  });

  it("dice cuál de los tres datos no sirve, en ese orden", () => {
    expect(validarFichaDeOpcion({ grupo: "", nombre: "", descripcion: "" })).toEqual({
      ok: false,
      error: "NOMBRE_DE_GRUPO_INVALIDO",
    });
    expect(validarFichaDeOpcion({ grupo: "Salsa", nombre: "<x>", descripcion: "" })).toEqual({
      ok: false,
      error: "NOMBRE_DE_OPCION_INVALIDO",
    });
    expect(validarFichaDeOpcion({ grupo: "Salsa", nombre: "Rosa", descripcion: "a\nb" })).toEqual({
      ok: false,
      error: "DESCRIPCION_DE_OPCION_INVALIDA",
    });
  });

  it("la descripción larga (más de 120) se rechaza al editar", () => {
    expect(validarDescripcionDeOpcion("a".repeat(120)).ok).toBe(true);
    expect(validarDescripcionDeOpcion("a".repeat(121))).toEqual({
      ok: false,
      error: "DESCRIPCION_DE_OPCION_INVALIDA",
    });
  });
});

describe("cuándo una ficha corresponde a una opción", () => {
  const ficha = { grupoClave: "salsa", nombreClave: "rosa" };
  it("solo con el mismo grupo y el mismo nombre", () => {
    expect(laFichaCorrespondeALaOpcion(ficha, { grupoClave: "salsa", nombreClave: "rosa" })).toBe(
      true,
    );
    expect(laFichaCorrespondeALaOpcion(ficha, { grupoClave: "salsa", nombreClave: "crema" })).toBe(
      false,
    );
    expect(
      laFichaCorrespondeALaOpcion(ficha, { grupoClave: "guarnicion", nombreClave: "rosa" }),
    ).toBe(false);
  });
});
