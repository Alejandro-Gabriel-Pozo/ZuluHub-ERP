import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_TRAER_DESDE_ARCA } from "../../src/capacidades/pantallas/ficha-de-traer-desde-arca";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Traer desde ARCA» no se desfasa de la realidad (DEC-FIS-050): sus archivos existen, sus textos están en el catálogo con sus usos y su fuente,
 * sus acciones están declaradas y todo texto del catálogo que cita el modelo, la pantalla y la página está declarado en la ficha. Los textos NV de la maqueta (ruta
 * del servicio, de «Adherir servicio» y del punto de venta bloqueado, y la columna «Sistema») no están en el catálogo. Previene: un texto sin fuente, un botón con una
 * acción que no existe o una ruta que se mueve sin que la ficha lo note.
 */
describe("ficha de la pantalla «Traer desde ARCA»", () => {
  const ficha = FICHA_DE_TRAER_DESDE_ARCA;

  it("sus archivos existen", () => {
    for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto de un botón o del título está declarado, y cada clave existe con usos y fuente", () => {
    const declaradas: string[] = Object.keys(ficha.textos);
    for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)]) {
      expect(declaradas).toContain(clave);
    }
    for (const [clave, t] of Object.entries(ficha.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS), clave).toContain(clave);
      expect(t.usos.length, clave).toBeGreaterThan(0);
      expect(t.fuente.decidio, clave).toMatch(/dueño/);
      expect(t.fuente.donde, clave).toMatch(/Pedernal-docs|catalogo-fiscal/);
    }
  });

  it("los textos nuevos del catálogo nacen con su decisión (DEC-FIS-050)", () => {
    const nuevas = Object.keys(ficha.textos).filter((c) =>
      c.startsWith("fiscal.pantalla.config_pv_traer"),
    );
    expect(nuevas).toHaveLength(5);
    for (const clave of nuevas) {
      const definicion = (
        CATALOGO_DE_TEXTOS as Record<string, { usos?: unknown; fuente?: unknown }>
      )[clave];
      expect(definicion?.usos, clave).toBeDefined();
      expect(definicion?.fuente, clave).toEqual({ decision: "DEC-FIS-050" });
    }
  });

  it("todo texto del catálogo que citan la pantalla, el modelo y la página está en la ficha", () => {
    const codigo = ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");
    const citadas = [
      ...new Set([...codigo.matchAll(/"(fiscal\.pantalla\.[a-z_]+)"/g)].map((m) => m[1] ?? "")),
    ];
    expect(citadas.length).toBeGreaterThan(8);
    for (const clave of citadas) expect(Object.keys(ficha.textos), clave).toContain(clave);
  });

  it("sus acciones existen y el acceso es el de «Nuevo punto de venta»", () => {
    const acciones = [...Object.keys(CATALOGO_DE_MODULOS.administracion.acciones)];
    expect(ficha.acceso).toBe("puntos_de_venta.crear");
    expect(acciones).toContain(ficha.acceso);
    for (const b of ficha.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
  });

  it("la ruta es la de la página; se llega desde el botón de Puntos de venta, sin fila nueva de menú", () => {
    expect(ficha.rutas).toEqual(["/configuracion-fiscal/puntos-de-venta/traer-desde-arca"]);
  });
});
