import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_CARGA_RAPIDA_DE_PRODUCTOS } from "../../src/capacidades/pantallas/ficha-de-carga-rapida-de-productos";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Carga rápida» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con su clave y su fuente, sus acciones están declaradas en el módulo `catalogo` y todo
 * texto del catálogo que cita el modelo está declarado en la ficha. Previene: un botón con una acción que no existe, un texto sin fuente o una ruta que se mueve sin que la ficha lo note.
 */
const FICHA = FICHA_DE_CARGA_RAPIDA_DE_PRODUCTOS;

describe("ficha de la pantalla «Carga rápida»", () => {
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
      expect(t.fuente.donde, clave).toMatch(/Pedernal-docs/);
    }
  });

  it("todo texto del catálogo que cita el modelo de la carga rápida está en la ficha", () => {
    const codigo = readFileSync(
      "apps/web/ui/plantillas/catalogo/modelo-de-carga-rapida.ts",
      "utf8",
    );
    const citadas = [
      ...new Set(
        [...codigo.matchAll(/"((?:catalogo|compras|receta)\.[a-z_.]+)"/g)].map((m) => m[1] ?? ""),
      ),
    ];
    expect(citadas.length).toBeGreaterThanOrEqual(6);
    for (const clave of citadas) expect(Object.keys(FICHA.textos), clave).toContain(clave);
  });

  it("sus acciones existen en el módulo catálogo y la ruta es la de la página", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.catalogo.acciones);
    expect(acciones).toContain(FICHA.acceso);
    for (const b of FICHA.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
    expect(FICHA.archivos).toContain(
      "apps/web/app/s/app/(operacion)/catalogo/productos/carga-rapida/page.tsx",
    );
  });
});
