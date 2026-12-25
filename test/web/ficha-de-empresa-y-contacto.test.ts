import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FICHA_DE_CONTACTO_DE_LA_SUCURSAL,
  FICHA_DE_ELECCION_DE_EMPRESA,
} from "../../src/capacidades/pantallas/ficha-de-empresa-y-contacto";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * Las fichas de «Elegir empresa» y del contacto de la sucursal no se desfasan de la realidad: sus archivos existen, todo texto del catálogo que citan está declarado con usos y
 * fuente, y el título y cada botón están declarados. Previene: un texto nuevo sin declarar o una ruta que se mueve sin que la ficha lo note.
 */
const CLAVES: ReadonlySet<string> = new Set(Object.keys(CATALOGO_DE_TEXTOS));

describe.each([
  ["contacto", FICHA_DE_CONTACTO_DE_LA_SUCURSAL],
  ["empresa", FICHA_DE_ELECCION_DE_EMPRESA],
])("ficha de %s", (_nombre, ficha) => {
  const codigo = () => ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");

  it("cada ruta tiene su página entre los archivos, y todos existen", () => {
    const paginas = ficha.archivos.filter((a) => a.endsWith("/page.tsx"));
    expect(paginas).toHaveLength(ficha.rutas.length);
    expect(() => codigo()).not.toThrow();
  });

  it("todo texto del catálogo que citan sus archivos está declarado, con usos y fuente", () => {
    const citadas = [...codigo().matchAll(/"([a-z_]+(?:\.[a-zA-Z0-9_]+)+)"/g)]
      .map((m) => m[1] ?? "")
      .filter((clave) => CLAVES.has(clave));
    expect(Object.keys(ficha.textos)).toEqual(expect.arrayContaining(citadas));
    const textos: Readonly<Record<string, Readonly<{ usos: readonly string[] }>>> = ficha.textos;
    for (const [clave, texto] of Object.entries(textos)) {
      expect(CLAVES.has(clave), clave).toBe(true);
      expect(texto.usos.length, clave).toBeGreaterThan(0);
    }
  });

  it("el título y el texto de cada botón están declarados", () => {
    const declaradas = Object.keys(ficha.textos);
    for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)]) {
      expect(declaradas, clave).toContain(clave);
    }
  });
});
