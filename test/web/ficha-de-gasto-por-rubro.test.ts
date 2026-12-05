import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import {
  RUTA_DE_EXPORTAR_EL_GASTO_POR_RUBRO,
  RUTA_DEL_GASTO_POR_RUBRO,
} from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import {
  FICHA_DE_GASTO_POR_RUBRO,
  type FichaDelGastoPorRubro,
} from "../../src/capacidades/pantallas/ficha-de-gasto-por-rubro";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Gasto por rubro y sucursal» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los seis nuevos son los aprobados tal cual, sus rutas son las de la aplicación, la acción
 * existe en el módulo y es de gerente y administrador, y la fila del menú coincide (acceso, rótulo, ruta y módulo). Previene: un texto o un botón que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDelGastoPorRubro = FICHA_DE_GASTO_POR_RUBRO;

describe("ficha de la pantalla «Gasto por rubro y sucursal»", () => {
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

  it("los seis textos nuevos son los aprobados tal cual y con su decisión; no hay otro texto propio del informe", () => {
    const aprobados = {
      "compras.gasto_por_rubro.titulo": "Gasto por rubro y sucursal",
      "compras.gasto_por_rubro.columna_compras": "Compras",
      "compras.gasto_por_rubro.columna_caja": "Caja",
      "compras.gasto_por_rubro.sin_rubro": "Sin rubro",
      "compras.gasto_por_rubro.salidas_con_factura": "Salidas con factura",
      "compras.gasto_por_rubro.nota_sin_iva": "Las salidas de caja no discriminan IVA",
    } as const;
    for (const [clave, texto] of Object.entries(aprobados)) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof aprobados].porDefecto).toBe(texto);
    }
    const propios = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("compras.gasto_por_rubro."),
    );
    expect(propios.sort()).toEqual(Object.keys(aprobados).sort());
    for (const clave of propios) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: { decision: "DEC-COM-101" },
      });
    }
  });

  it("es solo lectura: ningún botón envía una acción; la acción de acceso existe y es de gerente y administrador", () => {
    for (const b of FICHA.botones) expect("navega" in b.hace).toBe(true);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).toContain(FICHA.acceso);
    expect(PERMISOS_DE_COMPRAS["gastos.ver"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
    expect(PERMISOS_DE_COMPRAS["compras.exportar"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });

  it("las rutas son las de la aplicación y los estados de error son el genérico", () => {
    expect(FICHA.rutas).toEqual([RUTA_DEL_GASTO_POR_RUBRO]);
    expect(RUTA_DEL_GASTO_POR_RUBRO).toBe("/compras/gasto-por-rubro");
    expect(RUTA_DE_EXPORTAR_EL_GASTO_POR_RUBRO).toBe(`${RUTA_DEL_GASTO_POR_RUBRO}/exportar`);
    expect(FICHA.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });

  it("la fila del menú coincide con la ficha", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.clave === "gasto-por-rubro");
    expect(fila).toBeDefined();
    expect(fila).toMatchObject({
      area: "compras",
      modulo: "compras",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DEL_GASTO_POR_RUBRO,
    });
  });
});
