import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHA_DE_VERSIONES_DE_RECETA } from "../../src/capacidades/pantallas/ficha-de-versiones-de-receta";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de las pantallas «Versiones» y «Comparar» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, y cada enlace y estado usa un texto declarado.
 * Previene: un texto sin fuente, un enlace con un texto que no existe o un archivo que se mueve sin que la ficha lo note.
 */
describe("ficha de las pantallas «Versiones» y «Comparar»", () => {
  const ficha = FICHA_DE_VERSIONES_DE_RECETA;

  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("cada ruta es una página que está entre los archivos", () => {
    for (const ruta of ficha.rutas) {
      expect(ficha.archivos).toContain(`apps/web/app/s/app/(operacion)${ruta}/page.tsx`);
    }
  });

  it("todo texto de un enlace o estado está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [
      ...ficha.enlaces.map((e) => e.texto),
      ...Object.values(ficha.estados).filter((c): c is NonNullable<typeof c> => c !== null),
    ];
    const declaradas: string[] = Object.keys(ficha.textos);
    for (const clave of claves) expect(declaradas).toContain(clave);
    for (const [clave, t] of Object.entries(ficha.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los cuatro textos nuevos son exactamente los propuestos y llevan el DEC", () => {
    const nuevos = {
      "receta.comparar.agregado": "Agregado",
      "receta.comparar.quitado": "Quitado",
      "receta.comparar.cambio": "Cambió",
      "receta.comparar.sin_cambios": "No hay cambios.",
    } as const;
    for (const [clave, texto] of Object.entries(nuevos)) {
      const entrada = CATALOGO_DE_TEXTOS[clave as keyof typeof nuevos];
      expect(entrada.porDefecto).toBe(texto);
      expect("fuente" in entrada && entrada.fuente).toEqual({ decision: "DEC-PRO-007" });
    }
  });
});
