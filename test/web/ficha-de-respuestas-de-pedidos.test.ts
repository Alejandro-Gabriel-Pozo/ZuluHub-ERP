import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DE_COMPRAS } from "../../apps/web/ui/navegacion/menu-filas-compras";
import { textosDeRespuestas } from "../../apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-respuestas";
import { RUTA_DE_RESPUESTAS_DE_PEDIDOS } from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_RESPUESTAS_DE_PEDIDOS } from "../../src/capacidades/pantallas/ficha-de-respuestas-de-pedidos";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de «Respuestas a los pedidos de pago» no se desfasa: archivos, textos, permiso, ruta y fila del menú. Previene: un texto que nadie aprobó o una ruta que se mueve sin que la ficha lo note. */
describe("ficha de «Respuestas a los pedidos de pago»", () => {
  it("sus archivos existen y sus textos están en el catálogo", () => {
    for (const archivo of FICHA_DE_RESPUESTAS_DE_PEDIDOS.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
    for (const clave of Object.keys(FICHA_DE_RESPUESTAS_DE_PEDIDOS.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
    }
    for (const valor of Object.values(textosDeRespuestas())) expect(valor).not.toBe("");
  });

  it("la fila del menú apunta a la ruta con la acción de lectura, que existe en el módulo de compras", () => {
    expect(RUTA_DE_RESPUESTAS_DE_PEDIDOS).toBe(FICHA_DE_RESPUESTAS_DE_PEDIDOS.rutas[0]);
    expect(Object.keys(CATALOGO_DE_MODULOS.compras.acciones)).toContain(
      FICHA_DE_RESPUESTAS_DE_PEDIDOS.acceso,
    );
    expect(FILAS_DE_COMPRAS.find((f) => f.clave === "respuestas-de-pedidos")).toMatchObject({
      href: RUTA_DE_RESPUESTAS_DE_PEDIDOS,
      accion: FICHA_DE_RESPUESTAS_DE_PEDIDOS.acceso,
      etiqueta: FICHA_DE_RESPUESTAS_DE_PEDIDOS.titulo,
      perilla: null,
    });
  });
});
