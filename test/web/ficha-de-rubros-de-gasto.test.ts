import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { RUTA_DE_RUBROS_DE_GASTO } from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import {
  FICHA_DE_RUBROS_DE_GASTO,
  type FichaDeRubrosDeGasto,
} from "../../src/capacidades/pantallas/ficha-de-rubros-de-gasto";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Rubros de gasto» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los cuatro nuevos son los aceptados tal cual, las acciones de sus botones
 * existen en el módulo y la fila del menú coincide (acceso, rótulo, ruta y módulo). Previene: un botón o un texto que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDeRubrosDeGasto = FICHA_DE_RUBROS_DE_GASTO;

describe("ficha de la pantalla «Rubros de gasto»", () => {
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

  it("los cuatro textos nuevos son los aceptados tal cual, con su decisión y sus usos declarados", () => {
    expect(CATALOGO_DE_TEXTOS["compras.rubro.titulo"].porDefecto).toBe("Rubros de gasto");
    expect(CATALOGO_DE_TEXTOS["compras.rubro.nuevo"].porDefecto).toBe("Nuevo rubro");
    expect(CATALOGO_DE_TEXTOS["compras.rubro.desactivar"].porDefecto).toBe("Desactivar");
    expect(CATALOGO_DE_TEXTOS["compras.rubro.ya_existe"].porDefecto).toBe(
      "Ya existe un rubro con ese nombre",
    );
    const nuevos = Object.keys(CATALOGO_DE_TEXTOS).filter((c) => c.startsWith("compras.rubro."));
    expect(nuevos.sort()).toEqual([
      "compras.rubro.desactivar",
      "compras.rubro.nuevo",
      "compras.rubro.titulo",
      "compras.rubro.ya_existe",
    ]);
    for (const clave of nuevos) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: { decision: "DEC-COM-026" },
      });
    }
  });

  it("sus botones envían `rubros_de_gasto.administrar`, que existe en el módulo y es de gerente y administrador, y sin permiso no se dibujan", () => {
    expect(FICHA.botones.map((b) => [b.id, b.hace, b.sinPermiso])).toEqual([
      ["guardar-rubro", { envia: "rubros_de_gasto.administrar" }, "AUSENTE"],
      ["desactivar-rubro", { envia: "rubros_de_gasto.administrar" }, "AUSENTE"],
    ]);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).toContain("rubros_de_gasto.administrar");
    expect(PERMISOS_DE_COMPRAS["rubros_de_gasto.administrar"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
  });

  it("los dos estados de error son el mensaje genérico", () => {
    expect(FICHA.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });

  it("la fila del menú coincide con la ficha", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.clave === "rubros-de-gasto");
    expect(fila).toBeDefined();
    expect(fila).toMatchObject({
      area: "compras",
      modulo: "compras",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DE_RUBROS_DE_GASTO,
    });
    expect(FICHA.rutas).toEqual([RUTA_DE_RUBROS_DE_GASTO]);
  });
});
