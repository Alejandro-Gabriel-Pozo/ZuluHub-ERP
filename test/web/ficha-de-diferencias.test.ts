import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DE_COMPRAS } from "../../apps/web/ui/navegacion/menu-filas-compras";
import { textosDeDiferencias } from "../../apps/web/ui/plantillas/compras/diferencias/textos-de-diferencias";
import { RUTA_DE_DIFERENCIAS } from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_DIFERENCIAS } from "../../src/capacidades/pantallas/ficha-de-diferencias";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de «Diferencias de compra» no se desfasa: archivos, textos, permisos, ruta y fila del menú (solo con tres vías). Previene: un texto que nadie aprobó o una ruta que se mueve sin que la ficha lo note. */
describe("ficha de «Diferencias de compra»", () => {
  it("sus archivos existen y sus textos están en el catálogo", () => {
    for (const archivo of FICHA_DE_DIFERENCIAS.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
    for (const clave of Object.keys(FICHA_DE_DIFERENCIAS.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
    }
    const textos = textosDeDiferencias();
    expect(Object.keys(textos.resoluciones)).toHaveLength(6);
  });

  it("ruta, acciones y fila del menú existen y coinciden", () => {
    expect(FICHA_DE_DIFERENCIAS.rutas).toEqual([
      RUTA_DE_DIFERENCIAS,
      `${RUTA_DE_DIFERENCIAS}/[id]`,
    ]);
    const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);
    expect(acciones).toContain(FICHA_DE_DIFERENCIAS.acceso);
    for (const b of FICHA_DE_DIFERENCIAS.botones) expect(acciones).toContain(b.hace.envia);
    expect(FILAS_DE_COMPRAS.find((f) => f.clave === "diferencias-de-compra")).toMatchObject({
      href: RUTA_DE_DIFERENCIAS,
      accion: FICHA_DE_DIFERENCIAS.acceso,
      etiqueta: FICHA_DE_DIFERENCIAS.titulo,
      perilla: "conciliacion_de_tres_vias",
    });
  });
});
