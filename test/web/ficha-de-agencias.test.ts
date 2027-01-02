import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import {
  RUTA_DE_AGENCIAS,
  RUTA_DE_LIQUIDACIONES_DE_AGENCIAS,
} from "../../apps/web/ui/plantillas/agencias/rutas-de-agencias";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import {
  FICHA_DE_AGENCIAS,
  FICHA_DE_LIQUIDACIONES_DE_AGENCIAS,
} from "../../src/capacidades/pantallas/ficha-de-agencias";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** Las fichas de Agencias no se desfasan de la realidad. Previene: un botón, un texto o una fila de menú que se mueve sin que la ficha lo note. */
const FICHAS = [FICHA_DE_AGENCIAS, FICHA_DE_LIQUIDACIONES_DE_AGENCIAS];

describe("fichas de «Agencias» y «Liquidaciones de agencias»", () => {
  it("sus archivos existen y sus textos y acciones están en los catálogos", () => {
    for (const ficha of FICHAS) {
      for (const archivo of ficha.archivos) expect(() => readFileSync(archivo)).not.toThrow();
      for (const clave of [ficha.titulo, ...ficha.botones.map((b) => b.texto)]) {
        expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      }
      for (const accion of [ficha.acceso, ...ficha.botones.map((b) => b.envia)]) {
        expect(Object.keys(CATALOGO_DE_MODULOS.agencias.acciones)).toContain(accion);
      }
    }
  });

  it("sus filas del menú coinciden: módulo, acceso, rótulo y ruta", () => {
    const filas = FILAS_DEL_MENU.filter((f) => "modulo" in f && f.modulo === "agencias").map((f) =>
      "href" in f ? [f.href, f.accion, f.etiqueta] : [],
    );
    expect(filas).toEqual([
      [RUTA_DE_AGENCIAS, "agencias.ver", "agencias.titulo"],
      [RUTA_DE_LIQUIDACIONES_DE_AGENCIAS, "agencias.ver", "agencias.liquidaciones.titulo"],
    ]);
  });
});
