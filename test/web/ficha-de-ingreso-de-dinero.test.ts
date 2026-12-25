import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { FICHA_DE_INGRESO_DE_DINERO } from "../../src/capacidades/pantallas/ficha-de-ingreso-de-dinero";

/**
 * La ficha de «Ingreso de dinero» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo, sus acciones están declaradas en el módulo `caja` y la fila del menú coincide
 * (acceso y rótulo). Previene: un botón con una acción que no existe, un texto sin fuente o una ruta que se mueve sin que la ficha lo note.
 */
describe("ficha de la pantalla «Ingreso de dinero»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA_DE_INGRESO_DE_DINERO.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
  });

  it("todo texto del catálogo que usa está declarado con usos y fuente, y cada clave existe", () => {
    const claves = [
      FICHA_DE_INGRESO_DE_DINERO.titulo,
      ...FICHA_DE_INGRESO_DE_DINERO.botones.map((b) => b.texto),
    ];
    for (const clave of claves)
      expect(Object.keys(FICHA_DE_INGRESO_DE_DINERO.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA_DE_INGRESO_DE_DINERO.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.decidio).not.toMatch(/orquestador/i);
      expect(t.fuente.donde).toMatch(/^(arquitectura|src)\//);
    }
  });

  it("sus acciones existen en el módulo caja y el acceso es el de la fila del menú", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.caja.acciones);
    expect(acciones).toContain(FICHA_DE_INGRESO_DE_DINERO.acceso);
    for (const b of FICHA_DE_INGRESO_DE_DINERO.botones) {
      if (typeof b.hace === "object" && "envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
    const fila = FILAS_DEL_MENU.find(
      (f) => f.tipo === "pantalla" && f.clave === "ingreso-de-dinero",
    );
    expect(fila).toMatchObject({
      accion: FICHA_DE_INGRESO_DE_DINERO.acceso,
      etiqueta: FICHA_DE_INGRESO_DE_DINERO.titulo,
      href: FICHA_DE_INGRESO_DE_DINERO.rutas[0],
      modulo: "caja",
    });
  });
});
