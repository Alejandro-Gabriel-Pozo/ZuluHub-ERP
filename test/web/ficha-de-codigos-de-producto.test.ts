import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_CODIGOS_DE_PRODUCTO } from "../../src/capacidades/pantallas/ficha-de-codigos-de-producto";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Códigos de producto» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con su clave y su fuente, su acción está declarada en el módulo `catalogo` y todo
 * texto del catálogo que cita el modelo está declarado en la ficha. Previene: un botón con una acción que no existe, un texto sin fuente o una ruta que se mueve sin que la ficha lo note.
 */
const FICHA = FICHA_DE_CODIGOS_DE_PRODUCTO;

describe("ficha de la pantalla «Códigos de producto»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) {
      expect(() => readFileSync(archivo), archivo).not.toThrow();
    }
  });

  it("todo texto que usa está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [FICHA.titulo, ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length, clave).toBeGreaterThan(0);
      expect(t.fuente.decidio, clave).not.toMatch(/^el orquestador/i);
      expect(t.fuente.donde.length, clave).toBeGreaterThan(20);
    }
  });

  it("todo texto del catálogo que cita el modelo está en la ficha", () => {
    const codigo = readFileSync(
      "apps/web/ui/plantillas/catalogo/modelo-de-codigos-de-producto.ts",
      "utf8",
    );
    const citadas = [
      ...new Set([...codigo.matchAll(/"(catalogo\.[a-z_.]+)"/g)].map((m) => m[1] ?? "")),
    ];
    expect(citadas.length).toBeGreaterThanOrEqual(6);
    for (const clave of citadas) expect(Object.keys(FICHA.textos), clave).toContain(clave);
  });

  it("su acción existe en el módulo catálogo y la ruta es la de la página", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.catalogo.acciones);
    expect(acciones).toContain(FICHA.acceso);
    for (const b of FICHA.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
    expect(FICHA.archivos).toContain(
      "apps/web/app/s/app/(operacion)/catalogo/productos/codigos/page.tsx",
    );
  });
});
