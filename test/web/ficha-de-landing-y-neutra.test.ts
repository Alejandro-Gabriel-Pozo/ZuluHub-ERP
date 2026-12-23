import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHA_DE_LANDING_Y_NEUTRA as ficha } from "../../src/capacidades/pantallas/ficha-de-landing-y-neutra";

/**
 * La ficha de la presentación y de la neutra no se desfasa de la realidad: sus archivos existen, cada ruta tiene su página y cada botón y texto declarado está en ellos.
 * Previene: un texto público que cambia o una ruta que se mueve sin que la ficha lo note.
 */
const codigo = () => ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");

describe("ficha de la presentación y la neutra", () => {
  it("cada ruta tiene su página entre los archivos, y todos existen", () => {
    for (const ruta of ficha.rutas)
      expect(ficha.archivos).toContain(`apps/web/app/s${ruta}/page.tsx`);
    expect(() => codigo()).not.toThrow();
  });

  it("cada botón y cada texto declarado está en los archivos", () => {
    const plano = codigo().replace(/\s+/g, " ");
    for (const texto of [...ficha.botones.map((b) => b.texto), ...ficha.textosSinClave]) {
      expect(plano, texto).toContain(texto);
    }
  });
});
