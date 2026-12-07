import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { codigoDeCartaDesdeTexto } from "./datos-de-carta-publica";
import {
  LARGO_MAXIMO_DEL_NOMBRE_DE_DIRECCION,
  LARGO_MINIMO_DEL_NOMBRE_DE_DIRECCION,
  NOMBRES_RESERVADOS_DE_DIRECCION,
  nombreDeDireccionDesdeTexto,
  tieneFormaDeNombreDeDireccion,
} from "./nombre-de-direccion-de-carta";

describe("nombreDeDireccionDesdeTexto", () => {
  it("acepta minúsculas, dígitos y guiones sueltos, de 3 a 21 caracteres", () => {
    for (const bueno of ["abc", "mi-hotel", "hotel-del-lago-2", "404x", "a1b", "x".repeat(21)])
      expect(nombreDeDireccionDesdeTexto(bueno), bueno).toEqual({ ok: true, valor: bueno });
  });

  it("corrige sólo los espacios de los bordes y las mayúsculas", () => {
    expect(nombreDeDireccionDesdeTexto("  Mi-Hotel \n")).toEqual({ ok: true, valor: "mi-hotel" });
  });

  it("rechaza lo que no tiene la forma: largo, guiones al borde o dobles, símbolos, espacios, acentos, barra, punto y guion bajo", () => {
    for (const malo of [
      "",
      "ab",
      "x".repeat(22),
      "-abc",
      "abc-",
      "ab--cd",
      "mi hotel",
      "mi_hotel",
      "mi.hotel",
      "hotel/uno",
      "hotél",
      "ñandú",
      "a​bc",
      "abc\nabc",
      "%61bc",
      "../x",
      "<b>",
    ])
      expect(nombreDeDireccionDesdeTexto(malo), JSON.stringify(malo)).toEqual({
        ok: false,
        error: "NOMBRE_DE_DIRECCION_INVALIDO",
      });
  });

  it("rechaza cada nombre reservado (también con mayúsculas y espacios)", () => {
    expect(NOMBRES_RESERVADOS_DE_DIRECCION).toContain("portal");
    for (const reservado of NOMBRES_RESERVADOS_DE_DIRECCION) {
      expect(nombreDeDireccionDesdeTexto(reservado), reservado).toMatchObject({ ok: false });
      expect(nombreDeDireccionDesdeTexto(` ${reservado.toUpperCase()} `), reservado).toMatchObject({
        ok: false,
      });
    }
  });

  it("lo que la forma ya excluye de la lista de rutas fijas (`s`, `_next`, `favicon.ico`, `robots.txt`, `sitemap.xml`) no es un nombre", () => {
    for (const ruta of ["s", "_next", "favicon.ico", "robots.txt", "sitemap.xml"])
      expect(nombreDeDireccionDesdeTexto(ruta), ruta).toMatchObject({ ok: false });
  });

  it("los topes son 3 y 21: uno menos que el código más corto (22), así que un nombre nunca se confunde con un código", () => {
    expect(LARGO_MINIMO_DEL_NOMBRE_DE_DIRECCION).toBe(3);
    expect(LARGO_MAXIMO_DEL_NOMBRE_DE_DIRECCION).toBe(21);
    const codigoMasCorto = "A".repeat(22);
    expect(codigoDeCartaDesdeTexto(codigoMasCorto).ok).toBe(true);
    expect(tieneFormaDeNombreDeDireccion(codigoMasCorto)).toBe(false);
  });

  it("propiedad: ningún texto que sea un nombre válido tiene la forma de un código de carta", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (texto) => {
        const nombre = nombreDeDireccionDesdeTexto(texto);
        if (nombre.ok) expect(codigoDeCartaDesdeTexto(nombre.valor).ok).toBe(false);
      }),
      { numRuns: 400 },
    );
  });

  it("propiedad: lo que da como válido es idempotente y cumple la forma", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-zA-Z0-9 -]{0,30}$/), (texto) => {
        const nombre = nombreDeDireccionDesdeTexto(texto);
        if (!nombre.ok) return;
        expect(tieneFormaDeNombreDeDireccion(nombre.valor)).toBe(true);
        expect(nombreDeDireccionDesdeTexto(nombre.valor)).toEqual(nombre);
      }),
      { numRuns: 400 },
    );
  });
});

describe("tieneFormaDeNombreDeDireccion", () => {
  it("decide por largo y forma (no mira los reservados: eso es de la validación del nombre elegido)", () => {
    expect(tieneFormaDeNombreDeDireccion("portal")).toBe(true);
    expect(tieneFormaDeNombreDeDireccion("ab")).toBe(false);
    expect(tieneFormaDeNombreDeDireccion("Abc")).toBe(false);
    expect(tieneFormaDeNombreDeDireccion("aGD6JLL9SFT82W9bSN1byw")).toBe(false);
  });
});
