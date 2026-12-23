import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_RECETAS } from "../../src/capacidades/pantallas/ficha-de-recetas";
import { FICHA_DE_SECCIONES_DE_CARTA } from "../../src/capacidades/pantallas/ficha-de-secciones-de-carta";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * Las fichas de las secciones de la carta y de las recetas no se desfasan de la realidad: sus archivos existen, todo texto del catálogo que citan está declarado con usos y
 * fuente, cada acción existe en el catálogo de permisos y cada ruta tiene su página. Previene: un texto nuevo sin declarar, un botón con una acción que no existe o una ruta
 * que se mueve sin que la ficha lo note.
 */
const FICHAS = {
  secciones: FICHA_DE_SECCIONES_DE_CARTA,
  recetas: FICHA_DE_RECETAS,
};
const ACCIONES = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
const PAGINAS = "apps/web/app/s/app/(operacion)";
const CLAVES: ReadonlySet<string> = new Set(Object.keys(CATALOGO_DE_TEXTOS));

describe.each(Object.entries(FICHAS))("ficha de %s", (_nombre, ficha) => {
  const codigo = () => ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");

  it("cada ruta tiene su página entre los archivos, y todos existen", () => {
    for (const ruta of ficha.rutas) expect(ficha.archivos).toContain(`${PAGINAS}${ruta}/page.tsx`);
    expect(() => codigo()).not.toThrow();
  });

  it("todo texto del catálogo que citan sus archivos está declarado, con usos y fuente", () => {
    const citadas = [
      ...new Set([...codigo().matchAll(/"([a-z_]+(?:\.[a-zA-Z0-9_]+)+)"/g)].map((m) => m[1] ?? "")),
    ]
      .filter((clave) => CLAVES.has(clave))
      .sort();
    expect(Object.keys(ficha.textos).sort()).toEqual(citadas);
    const textos: Readonly<
      Record<string, Readonly<{ usos: readonly string[]; fuente: Readonly<{ donde: string }> }>>
    > = ficha.textos;
    for (const [clave, t] of Object.entries(textos)) {
      expect(t.usos.length, clave).toBeGreaterThan(0);
      expect(t.fuente.donde, clave).toMatch(/Pedernal-docs|arquitectura\/decisiones|catalogo-/);
    }
  });

  it("el título y el texto de cada botón están declarados, y sus acciones existen", () => {
    const declaradas = Object.keys(ficha.textos);
    for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)]) {
      expect(declaradas, clave).toContain(clave);
    }
    expect(ACCIONES).toContain(ficha.acceso);
    for (const b of ficha.botones) {
      if ("envia" in b.hace) expect(ACCIONES, b.id).toContain(b.hace.envia);
    }
  });
});
