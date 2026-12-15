import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISOS_DE_VENTA_SIN_EMISION } from "../../src/capacidades/permisos/permisos-de-venta_sin_emision";
import { FICHA_DE_EXPORTAR_COMPROBANTES } from "../../src/capacidades/pantallas/ficha-de-exportar-comprobantes";
import type { FichaDeVentasCargadas } from "../../src/capacidades/pantallas/ficha-de-ventas-cargadas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha del enlace «Exportar» de la lista no se desfasa de la realidad: sus archivos existen, su único texto es el ya aprobado de la exportación de compras (sin texto nuevo), el enlace se ofrece solo con
 * `ventas_cargadas.exportar` (gerente y administrador; el operador no) y no declara ninguna pantalla nueva. Previene: un botón o un texto que nadie aprobó y un permiso que se ensancha sin que la ficha lo note.
 */
const FICHA: FichaDeVentasCargadas = FICHA_DE_EXPORTAR_COMPROBANTES;

describe("ficha del enlace «Exportar» de la lista de comprobantes cargados", () => {
  it("sus archivos existen y no declara pantallas (es un enlace a una descarga)", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
    expect(FICHA.pantallas).toEqual([]);
  });

  it("todo texto está declarado con usos y fuente, existe en el catálogo y es el ya aprobado «Exportar»", () => {
    for (const b of FICHA.botones) expect(Object.keys(FICHA.textos)).toContain(b.texto);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
    expect(Object.keys(FICHA.textos)).toEqual(["compras.exportacion.exportar"]);
    expect(CATALOGO_DE_TEXTOS["compras.exportacion.exportar"].porDefecto).toBe("Exportar");
  });

  it("el enlace se ofrece con `ventas_cargadas.exportar` (gerente y administrador) y sin permiso no se dibuja", () => {
    expect(FICHA.botones.map((b) => [b.id, b.permiso, b.sinPermiso, b.hace])).toEqual([
      [
        "exportar-de-la-lista",
        "ventas_cargadas.exportar",
        "AUSENTE",
        { navega: "/ventas-cargadas/exportar" },
      ],
    ]);
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.exportar"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
  });
});
