import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import {
  RUTA_DE_EXPORTAR_EL_LIBRO_IVA,
  RUTA_DEL_LIBRO_IVA,
} from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import {
  FICHA_DE_LIBRO_IVA_DE_COMPRAS,
  type FichaDeLibroIvaDeCompras,
} from "../../src/capacidades/pantallas/ficha-de-libro-iva-de-compras";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Libro IVA Compras» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los dos nuevos son los aprobados tal cual, sus rutas son las de la aplicación, la acción
 * existe en el módulo y es de gerente y administrador, y la fila del menú coincide (acceso, rótulo, ruta y módulo). Previene: un texto o un botón que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDeLibroIvaDeCompras = FICHA_DE_LIBRO_IVA_DE_COMPRAS;

describe("ficha de la pantalla «Libro IVA Compras»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [FICHA.titulo, ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los textos propios del libro son los de su decisión y no hay otro: los dos aprobados, el aviso de «Otro tributo» y la marca del crédito confirmado", () => {
    expect(CATALOGO_DE_TEXTOS["compras.libro_iva.titulo"].porDefecto).toBe("Libro IVA Compras");
    expect(CATALOGO_DE_TEXTOS["compras.libro_iva.credito_fiscal_computable"].porDefecto).toBe(
      "Crédito fiscal computable",
    );
    const propios = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("compras.libro_iva."),
    );
    const aviso = [
      "compras.libro_iva.aviso_otro_tributo",
      "compras.libro_iva.aviso_otro_tributo_uno",
    ];
    expect(propios.sort()).toEqual([
      ...aviso,
      "compras.libro_iva.credito_fiscal_computable",
      "compras.libro_iva.marca_de_alta_posterior",
      "compras.libro_iva.titulo",
    ]);
    for (const clave of propios) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: {
          decision: aviso.includes(clave)
            ? "DEC-COM-233"
            : clave === "compras.libro_iva.marca_de_alta_posterior"
              ? "DEC-COM-292"
              : "DEC-COM-071",
        },
      });
    }
  });

  it("es solo lectura: ningún botón envía una acción; la acción de acceso existe y es de gerente y administrador", () => {
    for (const b of FICHA.botones) expect("navega" in b.hace).toBe(true);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).toContain(FICHA.acceso);
    expect(PERMISOS_DE_COMPRAS["compras.exportar"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });

  it("las rutas son las de la aplicación y los estados de error son el genérico", () => {
    expect(FICHA.rutas).toEqual([RUTA_DEL_LIBRO_IVA]);
    expect(RUTA_DEL_LIBRO_IVA).toBe("/compras/libro-iva");
    expect(RUTA_DE_EXPORTAR_EL_LIBRO_IVA).toBe(`${RUTA_DEL_LIBRO_IVA}/exportar`);
    expect(FICHA.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });

  it("la fila del menú coincide con la ficha", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.clave === "libro-iva-compras");
    expect(fila).toBeDefined();
    expect(fila).toMatchObject({
      area: "compras",
      modulo: "compras",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DEL_LIBRO_IVA,
    });
  });
});
