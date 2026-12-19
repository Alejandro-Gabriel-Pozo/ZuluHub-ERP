import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { FICHA_DE_COMPROBANTES_DE_UN_CLIENTE as FICHA } from "../../src/capacidades/pantallas/ficha-de-comprobantes-de-un-cliente";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Comprobantes de un cliente» no se desfasa de la realidad: sus archivos existen, todo texto que usa es uno ya aprobado del listado de comprobantes (sin texto nuevo), el permiso que
 * exige es `comprobantes.ver` y esa es la acción de la consulta. Previene: un texto o un botón que nadie aprobó y un permiso que se ensancha sin que la ficha lo note.
 */
describe("ficha de «Comprobantes de un cliente»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, existe en el catálogo y es de los ya aprobados del listado (sin texto nuevo)", () => {
    for (const b of FICHA.botones) expect(Object.keys(FICHA.textos)).toContain(b.texto);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(clave.startsWith("fiscal.pantalla.listado_")).toBe(true);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
    expect(CATALOGO_DE_TEXTOS["fiscal.pantalla.listado_titulo"].porDefecto).toBe("Comprobantes");
  });

  it("el título que el modelo usa para las columnas existe en el catálogo", () => {
    const modelo = readFileSync(FICHA.archivos[1], "utf8");
    expect(modelo).toContain("fiscal.pantalla.listado_rotulo_sucursal");
    expect(modelo).toContain("fiscal.pantalla.listado_pagina_siguiente");
  });

  it("todo lo que ofrece exige `comprobantes.ver` (sin permiso no se dibuja) y esa acción existe", () => {
    for (const b of FICHA.botones) {
      expect(b.permiso).toBe("comprobantes.ver");
      expect(b.sinPermiso).toBe("AUSENTE");
    }
    expect(FICHA.pantallas).toEqual([
      { ruta: "/facturacion/comprobantes/por-cliente", accion: "comprobantes.ver" },
    ]);
    expect(Object.keys(PERMISOS_DE_EMPRESA)).toContain("comprobantes.ver");
  });

  it("la página y el enlace de la ficha del cliente piden `comprobantes.ver`", () => {
    const enlace = readFileSync("apps/web/app/s/app/(operacion)/clientes/[id]/page.tsx", "utf8");
    expect(enlace).toContain("puedeVerComprobantes");
    expect(enlace).toContain("direccionDeLosComprobantesDeUnCliente");
  });
});
