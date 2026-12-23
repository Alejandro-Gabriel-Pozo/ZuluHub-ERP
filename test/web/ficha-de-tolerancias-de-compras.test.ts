import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { textosDeTolerancias } from "../../apps/web/ui/plantillas/compras/diferencias/textos-de-tolerancias";
import { RUTA_DE_TOLERANCIAS } from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_TOLERANCIAS_DE_COMPRAS } from "../../src/capacidades/pantallas/ficha-de-tolerancias-de-compras";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de las tolerancias de compras no se desfasa: archivos, textos, permisos y ruta. Previene: un texto que nadie aprobó o una ruta que se mueve sin que la ficha lo note. */
describe("ficha de las tolerancias de compras", () => {
  it("sus archivos, textos, ruta y acciones existen", () => {
    for (const archivo of FICHA_DE_TOLERANCIAS_DE_COMPRAS.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
    for (const clave of Object.keys(FICHA_DE_TOLERANCIAS_DE_COMPRAS.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
    }
    for (const valor of Object.values(textosDeTolerancias())) expect(valor).not.toBe("");
    expect(FICHA_DE_TOLERANCIAS_DE_COMPRAS.rutas).toEqual([RUTA_DE_TOLERANCIAS]);
    const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);
    expect(acciones).toContain(FICHA_DE_TOLERANCIAS_DE_COMPRAS.acceso);
    for (const b of FICHA_DE_TOLERANCIAS_DE_COMPRAS.botones) {
      expect(acciones).toContain(b.hace.envia);
    }
  });
});
