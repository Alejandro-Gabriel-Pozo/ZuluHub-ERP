import { globSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ESCENARIOS } from "./catalogo";

/**
 * El catálogo de escenarios (`catalogo.ts`) y la carpeta dicen lo mismo: todo archivo de escenario figura en el catálogo y toda entrada tiene su archivo, con números y
 * archivos sin repetir. Previene: un escenario que nadie lista (y que nadie sabe que corre) o un título del catálogo que ya no prueba nada.
 */
const CARPETA = import.meta.dirname;
const escenarios = Object.values(ESCENARIOS);

describe("catálogo de escenarios", () => {
  it("cada archivo de escenario de la carpeta figura en el catálogo y cada entrada tiene su archivo", () => {
    const enLaCarpeta = globSync("[0-9][0-9]-*.test.ts", { cwd: CARPETA }).sort();
    expect(enLaCarpeta).toEqual(escenarios.map((x) => x.archivo).sort());
  });

  it("los números y los archivos no se repiten, y el nombre del archivo empieza con su número", () => {
    expect(new Set(escenarios.map((x) => x.id)).size).toBe(escenarios.length);
    expect(new Set(escenarios.map((x) => x.archivo)).size).toBe(escenarios.length);
    for (const x of escenarios) {
      expect(x.archivo.startsWith(String(x.id).padStart(2, "0") + "-")).toBe(true);
      expect(
        new RegExp(`^Escenario ${x.id}( \\(conducta actual, a revisar\\))?: `).test(x.titulo),
      ).toBe(true);
    }
  });

  it("los escenarios de conducta actual lo dicen en el título, y solo ellos", () => {
    for (const x of escenarios) {
      const dice = x.titulo.includes("conducta actual, a revisar");
      expect(dice).toBe("conductaActualARevisar" in x);
    }
  });

  it("VIOLACIÓN INYECTADA: un archivo de escenario que el catálogo no lista se detecta", () => {
    const enLaCarpeta = [
      ...globSync("[0-9][0-9]-*.test.ts", { cwd: CARPETA }),
      "99-sin-listar.test.ts",
    ].sort();
    expect(enLaCarpeta).not.toEqual(escenarios.map((x) => x.archivo).sort());
  });
});
