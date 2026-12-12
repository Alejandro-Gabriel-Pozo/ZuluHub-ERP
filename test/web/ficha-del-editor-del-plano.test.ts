import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OPCIONES } from "../../apps/web/ui/plantillas/salon/opciones-del-editor";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DEL_EDITOR_DEL_PLANO } from "../../src/capacidades/pantallas/ficha-del-editor-del-plano";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Armar el salón» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con uso y fuente del dueño, su acceso está declarado en el módulo `salon` y cada figura de la paleta tiene su
 * texto declarado. Previene: un botón o un texto sin fuente, y un archivo que se mueve sin que la ficha lo note.
 */
describe("ficha de la pantalla «Armar el salón»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA_DEL_EDITOR_DEL_PLANO.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
  });

  it("todo texto que usa está declarado con usos y fuente del dueño, y cada clave existe en el catálogo", () => {
    const claves = [
      FICHA_DEL_EDITOR_DEL_PLANO.titulo,
      ...FICHA_DEL_EDITOR_DEL_PLANO.botones.map((b) => b.texto),
      ...OPCIONES.map((o) => o.clave),
    ];
    for (const clave of claves) {
      expect(Object.keys(FICHA_DEL_EDITOR_DEL_PLANO.textos)).toContain(clave);
    }
    for (const [clave, t] of Object.entries(FICHA_DEL_EDITOR_DEL_PLANO.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.decidio).not.toMatch(/orquestador/i);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("su acceso existe en el módulo salon y cada botón envía una acción que existe", () => {
    const acciones = Object.keys(CATALOGO_DE_MODULOS.salon.acciones);
    expect(acciones).toContain(FICHA_DEL_EDITOR_DEL_PLANO.acceso);
    for (const b of FICHA_DEL_EDITOR_DEL_PLANO.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
  });
});
