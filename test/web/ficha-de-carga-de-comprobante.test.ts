import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RUTA_DE_CARGAR_COMPROBANTE } from "../../apps/web/ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { PERMISOS_DE_VENTA_SIN_EMISION } from "../../src/capacidades/permisos/permisos-de-venta_sin_emision";
import { FICHA_DE_CARGA_DE_COMPROBANTE } from "../../src/capacidades/pantallas/ficha-de-carga-de-comprobante";
import type { FichaDeVentasCargadas } from "../../src/capacidades/pantallas/ficha-de-ventas-cargadas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de la pantalla «Cargar comprobante» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los de la maqueta son los aceptados tal cual, el botón y el
 * formulario se ofrecen con `ventas_cargadas.cargar` (los tres roles) y la ruta es la que usa el código. Previene: un botón o un texto que nadie aprobó y una ruta que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDeVentasCargadas = FICHA_DE_CARGA_DE_COMPROBANTE;

describe("ficha de la pantalla «Cargar comprobante»", () => {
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

  it("los textos propios de la carga son los de la maqueta v14 (DEC-CVC-012) y los dos delegados (DEC-CVC-046), tal cual", () => {
    const textoDe = (c: string): string =>
      CATALOGO_DE_TEXTOS[c as keyof typeof CATALOGO_DE_TEXTOS].porDefecto;
    expect(textoDe("ventas_cargadas.accion.cargar")).toBe("Cargar comprobante");
    expect(textoDe("ventas_cargadas.carga.numero")).toBe("Número");
    expect(textoDe("ventas_cargadas.carga.importe_sin_iva")).toBe("Importe sin IVA.");
    expect(textoDe("ventas_cargadas.carga.importe_con_iva")).toBe(
      "El importe del papel, con IVA incluido: el sistema separa el neto y el IVA.",
    );
    expect(textoDe("ventas_cargadas.carga.cae")).toBe("CAE informado");
    expect(textoDe("ventas_cargadas.carga.cae_ayuda")).toBe(
      "Lo escribís vos (opcional): no se valida contra ARCA.",
    );
    expect(textoDe("ventas_cargadas.carga.pendiente_de_cobro")).toBe("Pendiente de cobro");
    expect(textoDe("ventas_cargadas.carga.guardado")).toBe("Comprobante guardado");
    expect(textoDe("ventas_cargadas.carga.sin_puntos")).toBe(
      "Todavía no hay puntos de venta externos en esta sucursal.",
    );
    expect(textoDe("ventas_cargadas.carga.cargar_otro")).toBe("Cargar otro");
    const propios = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      /^ventas_cargadas\.(carga\.|accion\.cargar)/.test(c),
    );
    expect(propios).toHaveLength(18);
    for (const clave of propios) {
      const definicion = CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS] as {
        fuente?: { decision?: string };
      };
      expect(["DEC-CVC-012", "DEC-CVC-046"]).toContain(definicion.fuente?.decision);
    }
  });

  it("sus botones se ofrecen con `ventas_cargadas.cargar` y la ruta es la del código", () => {
    for (const boton of FICHA.botones) {
      expect(boton.permiso).toBe("ventas_cargadas.cargar");
      expect(boton.sinPermiso).toBe("AUSENTE");
    }
    expect(FICHA.pantallas.map((p) => [p.ruta, p.acceso])).toEqual([
      [RUTA_DE_CARGAR_COMPROBANTE, "ventas_cargadas.cargar"],
    ]);
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.cargar"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
      "OPERADOR",
    ]);
  });
});
