import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHA_DE_SUCURSAL_DE_LA_BARRA } from "../../src/capacidades/pantallas/ficha-de-sucursal-de-la-barra";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de la pieza «Sucursal de la barra» no se desfasa: sus archivos existen y sus tres textos son claves ya aprobadas que dicen lo mismo (la pieza no inventa ninguno). Previene: un archivo que se
 * mueve sin que la ficha lo note y un texto nuevo que entra sin su aprobación.
 */
describe("ficha de la sucursal de la barra", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA_DE_SUCURSAL_DE_LA_BARRA.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
  });

  it("solo usa textos que ya existen en el catálogo y dicen lo aprobado", () => {
    for (const [clave, dice] of Object.entries(FICHA_DE_SUCURSAL_DE_LA_BARRA.textos)) {
      const definicion = (CATALOGO_DE_TEXTOS as Record<string, { porDefecto: string }>)[clave];
      expect(definicion?.porDefecto).toBe(dice);
    }
  });

  it("no hay ningún texto nuevo: solo las tres claves aprobadas", () => {
    expect(Object.keys(FICHA_DE_SUCURSAL_DE_LA_BARRA.textos).sort()).toEqual([
      "fiscal.pantalla.listado_sucursal_cerrada",
      "sucursal.elegir",
      "sucursal.etiqueta",
    ]);
  });
});
