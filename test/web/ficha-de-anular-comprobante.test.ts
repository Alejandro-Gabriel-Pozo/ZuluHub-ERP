import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISOS_DE_VENTA_SIN_EMISION } from "../../src/capacidades/permisos/permisos-de-venta_sin_emision";
import { FICHA_DE_ANULAR_COMPROBANTE } from "../../src/capacidades/pantallas/ficha-de-anular-comprobante";
import type { FichaDeVentasCargadas } from "../../src/capacidades/pantallas/ficha-de-ventas-cargadas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de la pantalla «Anular» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente y son los aprobados tal cual, y el botón se ofrece con `ventas_cargadas.anular`
 * (gerente y administrador; el operador no). Previene: un botón o un texto que nadie aprobó y un permiso que se ensancha sin que la ficha lo note.
 */
const FICHA: FichaDeVentasCargadas = FICHA_DE_ANULAR_COMPROBANTE;

describe("ficha de la pantalla «Anular»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [...FICHA.pantallas.map((p) => p.titulo), ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los textos son los aprobados tal cual", () => {
    const textoDe = (c: string): string =>
      CATALOGO_DE_TEXTOS[c as keyof typeof CATALOGO_DE_TEXTOS].porDefecto;
    expect(textoDe("ventas_cargadas.accion.anular")).toBe("Anular");
    expect(textoDe("ventas_cargadas.anular.titulo")).toBe("Anular · {comprobante}");
    expect(textoDe("ventas_cargadas.anular.motivo")).toBe("Motivo");
    expect(textoDe("ventas_cargadas.anular.primero_la_nota")).toBe("Primero se anula la nota.");
    expect(textoDe("ventas_cargadas.error.factura_con_notas")).toBe(
      "No se puede anular: tiene notas vigentes.",
    );
    expect(textoDe("ventas_cargadas.error.ya_anulado")).toBe("Este comprobante ya está anulado.");
  });

  it("los botones se ofrecen con `ventas_cargadas.anular` (gerente y administrador, no el operador) y sin permiso no se dibujan", () => {
    for (const boton of FICHA.botones) {
      expect(boton.permiso).toBe("ventas_cargadas.anular");
      expect(boton.sinPermiso).toBe("AUSENTE");
    }
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.anular"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
    expect(FICHA.pantallas.map((p) => p.acceso)).toEqual(["ventas_cargadas.anular"]);
  });
});
