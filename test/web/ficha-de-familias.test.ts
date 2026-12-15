import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { RUTA_DE_FAMILIAS } from "../../apps/web/ui/plantillas/catalogo/modelo-de-familias";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_FAMILIAS } from "../../src/capacidades/pantallas/ficha-de-familias";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { TEXTOS_DE_FAMILIAS } from "../../src/capacidades/vocabulario/textos-de-familias";

/**
 * La ficha de «Familias» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con uso y fuente de dueño, sus acciones son las de `productos.*` del módulo `catalogo` y la fila
 * del menú coincide (acceso, rótulo, ruta y módulo). Previene: un botón o un texto que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */
describe("ficha de la pantalla «Familias»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA_DE_FAMILIAS.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
  });

  it("todo texto que usa está declarado con usos y fuente de dueño, y cada clave existe en el catálogo", () => {
    const claves = [FICHA_DE_FAMILIAS.titulo, ...FICHA_DE_FAMILIAS.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA_DE_FAMILIAS.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA_DE_FAMILIAS.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.decidio).not.toMatch(/orquestador|SIN_APROBAR/i);
      expect(t.fuente.donde).toMatch(/Pedernal-docs|DDD/);
    }
  });

  it("todo texto propio de la pantalla está en la ficha y en el catálogo con su uso y su decisión de la familia CAT", () => {
    for (const [clave, def] of Object.entries(TEXTOS_DE_FAMILIAS)) {
      expect(Object.keys(FICHA_DE_FAMILIAS.textos), clave).toContain(clave);
      expect(def.usos.length).toBeGreaterThan(0);
      expect(def.fuente).toMatchObject({
        decision: expect.stringMatching(/^DEC-CAT-\d{3}$/) as string,
      });
    }
  });

  it("sus botones son desactivar, reactivar, guardar los interruptores, quitar, agregar, guardar el nombre dentro de la familia, nueva familia, el nombre y guardar el nombre, cada uno con su permiso, y sin permiso salen apagados (agregar y nueva familia no se ofrecen); los dos estados son el genérico", () => {
    expect(FICHA_DE_FAMILIAS.botones.map((b) => [b.id, b.hace, b.sinPermiso])).toEqual([
      ["desactivar", { envia: "productos.editar" }, "APAGADO"],
      ["reactivar", { envia: "productos.editar" }, "APAGADO"],
      ["guardar-interruptores", { envia: "productos.editar" }, "APAGADO"],
      ["quitar", { envia: "productos.editar" }, "APAGADO"],
      ["agregar-producto", { navega: "/catalogo/familias/[id]/agregar" }, "AUSENTE"],
      ["guardar-nombre-en-la-familia", { envia: "productos.editar" }, "APAGADO"],
      ["nueva-familia", { navega: "/catalogo/familias/nueva" }, "AUSENTE"],
      ["nombre-de-la-familia", { navega: "/catalogo/familias/[id]/nombre" }, "APAGADO"],
      ["guardar-nombre", { envia: "productos.editar" }, "APAGADO"],
    ]);
    expect(FICHA_DE_FAMILIAS.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });

  it("sus acciones existen en el catálogo, del módulo catálogo", () => {
    const acciones = [
      FICHA_DE_FAMILIAS.acceso,
      ...FICHA_DE_FAMILIAS.botones.flatMap((b) => ("envia" in b.hace ? [b.hace.envia] : [])),
    ];
    for (const accion of acciones) {
      expect(Object.keys(CATALOGO_DE_MODULOS.catalogo.acciones)).toContain(accion);
    }
    expect(FICHA_DE_FAMILIAS.acceso).toBe("productos.ver");
  });

  it("la fila del menú de Catálogo coincide con la ficha y la ruta es la de Catálogo", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.clave === "familias");
    expect(fila).toMatchObject({
      area: "catalogo",
      grupo: "carta",
      modulo: "catalogo",
      accion: FICHA_DE_FAMILIAS.acceso,
      etiqueta: FICHA_DE_FAMILIAS.titulo,
      href: RUTA_DE_FAMILIAS,
    });
    expect(FICHA_DE_FAMILIAS.rutas).toEqual([
      RUTA_DE_FAMILIAS,
      "/catalogo/familias/[id]",
      "/catalogo/familias/[id]/agregar",
      "/catalogo/familias/nueva",
      "/catalogo/familias/[id]/nombre",
    ]);
  });
});
