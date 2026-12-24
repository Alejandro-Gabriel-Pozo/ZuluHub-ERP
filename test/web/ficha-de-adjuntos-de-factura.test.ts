import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_ADJUNTOS_DE_FACTURA as FICHA } from "../../src/capacidades/pantallas/ficha-de-adjuntos-de-factura";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";
import { textosDeAdjuntos } from "../../apps/web/ui/plantillas/compras/adjuntos/textos-de-adjuntos";

/** La ficha de «Adjuntos» no se desfasa: sus archivos existen, sus textos están en el catálogo con fuente y las acciones de sus botones existen en compras. */
describe("ficha de los adjuntos de una factura", () => {
  const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);

  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("los textos de botones y estados están declarados, existen y tienen fuente", () => {
    const claves = [...FICHA.botones.map((b) => b.texto), ...Object.values(FICHA.estados)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los botones envían acciones de compras y nacen ausentes sin permiso", () => {
    for (const b of FICHA.botones) {
      expect(acciones).toContain(b.hace.envia);
      expect(b.sinPermiso).toBe("AUSENTE");
    }
    expect(Object.keys(FICHA.accesos)).toEqual([...FICHA.rutas]);
  });

  it("cada texto que resuelve la pantalla (menos los genéricos) está en la ficha", () => {
    const propios = Object.entries(textosDeAdjuntos()).filter(
      ([clave]) => !["cancelar", "cerrar", "reintentar"].includes(clave),
    );
    expect(Object.keys(FICHA.textos)).toHaveLength(propios.length);
  });
});
