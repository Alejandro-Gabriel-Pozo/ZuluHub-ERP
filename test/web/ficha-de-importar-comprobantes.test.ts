import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISOS_DE_VENTA_SIN_EMISION } from "../../src/capacidades/permisos/permisos-de-venta_sin_emision";
import { FICHA_DE_IMPORTAR_COMPROBANTES } from "../../src/capacidades/pantallas/ficha-de-importar-comprobantes";
import type { FichaDeVentasCargadas } from "../../src/capacidades/pantallas/ficha-de-ventas-cargadas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de la pantalla del importador de ARCA no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los de la maqueta y los del inventario son los aceptados tal
 * cual y los botones propios se ofrecen con `ventas_cargadas.importar` (gerente y administrador; el operador no). Previene: un botón o un texto que nadie aprobó y un permiso que se ensancha sin que la ficha lo note.
 */
const FICHA: FichaDeVentasCargadas = FICHA_DE_IMPORTAR_COMPROBANTES;

describe("ficha de la pantalla del importador de ARCA", () => {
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

  it("la ficha declara TODOS los textos del importador del catálogo (ninguno sin dueño)", () => {
    const delCatalogo = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("ventas_cargadas.importar."),
    );
    for (const clave of delCatalogo) expect(Object.keys(FICHA.textos)).toContain(clave);
  });

  it("los textos son los aceptados tal cual (la maqueta v14 y el inventario de la fila 173)", () => {
    const textoDe = (c: string): string =>
      CATALOGO_DE_TEXTOS[c as keyof typeof CATALOGO_DE_TEXTOS].porDefecto;
    expect(textoDe("ventas_cargadas.importar.titulo")).toBe("Subir reporte descargado de ARCA");
    expect(textoDe("ventas_cargadas.importar.validar")).toBe("Confirmar importación");
    expect(textoDe("ventas_cargadas.importar.validada")).toBe("Importación confirmada");
    expect(textoDe("ventas_cargadas.importar.error.otro_cuit")).toBe("El archivo es de otro CUIT");
    expect(textoDe("ventas_cargadas.importar.error.faltan")).toBe("Faltan las columnas {lista}");
    expect(textoDe("ventas_cargadas.importar.problema.otra_sucursal")).toBe(
      "Punto de venta de otra sucursal",
    );
    expect(textoDe("ventas_cargadas.importar.problema.tipo_no_soportado")).toBe(
      "Tipo de comprobante no soportado",
    );
    expect(textoDe("ventas_cargadas.importar.lote.no_se_pudo")).toBe(
      "No se pudo importar este punto de venta. Volvé a confirmar: lo ya importado no se repite.",
    );
  });

  it("los botones se ofrecen con `ventas_cargadas.importar` (el operador no) y sin permiso no se dibujan", () => {
    for (const boton of FICHA.botones) {
      expect(boton.sinPermiso).toBe("AUSENTE");
      if (boton.permiso !== "ventas_cargadas.ver") {
        expect(boton.permiso).toBe("ventas_cargadas.importar");
      }
    }
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.importar"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
    expect(FICHA.pantallas.map((p) => p.acceso)).toEqual(["ventas_cargadas.importar"]);
  });
});
