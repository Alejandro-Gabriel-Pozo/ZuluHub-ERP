import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rutaDeCargarLaFacturaDeLaCompra } from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { textosDeFacturaDeLaCompra } from "../../apps/web/ui/plantillas/compras/factura-de-la-compra/textos-de-factura-de-la-compra";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_FACTURA_DE_LA_COMPRA } from "../../src/capacidades/pantallas/ficha-de-factura-de-la-compra";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de «Cargar factura» sobre una compra ya recibida no se desfasa: archivos, textos, acciones y ruta. Previene: un botón o un texto que nadie aprobó y una ruta que se mueve sin que la ficha lo note. */
describe("ficha de «Cargar factura» sobre una compra ya recibida", () => {
  const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);

  it("sus archivos existen y la ruta es la que arma la pantalla", () => {
    for (const archivo of FICHA_DE_FACTURA_DE_LA_COMPRA.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
    expect(rutaDeCargarLaFacturaDeLaCompra("[id]")).toBe(FICHA_DE_FACTURA_DE_LA_COMPRA.rutas[0]);
  });

  it("sus textos están en el catálogo, sus acciones existen y sin permiso no se ofrece", () => {
    for (const clave of Object.keys(FICHA_DE_FACTURA_DE_LA_COMPRA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
    }
    for (const b of FICHA_DE_FACTURA_DE_LA_COMPRA.botones) {
      expect(Object.keys(FICHA_DE_FACTURA_DE_LA_COMPRA.textos)).toContain(b.texto);
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
      expect(b.sinPermiso).toBe("AUSENTE");
    }
    for (const accion of Object.values(FICHA_DE_FACTURA_DE_LA_COMPRA.accesos)) {
      expect(acciones).toContain(accion);
    }
    for (const valor of Object.values(textosDeFacturaDeLaCompra())) expect(valor).not.toBe("");
  });
});
