import { describe, expect, it } from "vitest";
import { rutaPublicaDeLaCarta } from "./ruta-publica";

const CODIGO = "V0f1-JXVd5GgTd6WPK2pcg";

describe("rutaPublicaDeLaCarta (DEC-CAT-052)", () => {
  it("con nombre de dirección vigente, la dirección es /<nombre>", () => {
    expect(rutaPublicaDeLaCarta({ codigo: CODIGO, nombreDeDireccion: "los-miches" })).toBe(
      "/los-miches",
    );
  });

  it("sin nombre, el código como siempre", () => {
    expect(rutaPublicaDeLaCarta({ codigo: CODIGO, nombreDeDireccion: null })).toBe(`/${CODIGO}`);
  });

  it("el nombre que está guardado HOY manda: si se reemplaza o se quita, la dirección lo sigue", () => {
    expect(rutaPublicaDeLaCarta({ codigo: CODIGO, nombreDeDireccion: "la-terraza" })).toBe(
      "/la-terraza",
    );
    expect(rutaPublicaDeLaCarta({ codigo: CODIGO, nombreDeDireccion: null })).toBe(`/${CODIGO}`);
  });

  it("violación inyectada: un nombre que no es exactamente válido nunca se usa, cae al código", () => {
    for (const malo of [
      "",
      "ab",
      "Los-Miches",
      " los-miches",
      "los--miches",
      "-miches",
      "los/miches",
      "../admin",
      "portal",
      "api",
      "a".repeat(22),
      "los miches",
      "miches?x=1",
    ]) {
      expect(rutaPublicaDeLaCarta({ codigo: CODIGO, nombreDeDireccion: malo }), malo).toBe(
        `/${CODIGO}`,
      );
    }
  });

  it("el código se escapa como parte de una dirección", () => {
    expect(rutaPublicaDeLaCarta({ codigo: "a/b?c", nombreDeDireccion: null })).toBe("/a%2Fb%3Fc");
  });
});
