import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El plan de mutación sin aristas de tipo puro es una relajación del CI (se corre menos que antes en un pull request; la nocturna de `main` corre todo): tiene que figurar VIGENTE en
 * `arquitectura/deuda/relajaciones-de-pruebas.json` mientras el planificador la aplique, y a la inversa. Cada caso es una violación inyectada. Previene: que el recorte vuelva o se quede sin que nadie lo sepa.
 */

const RAIZ = join(import.meta.dirname, "..", "..");
const ID = "mutacion-sin-aristas-de-tipo";

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

/** ¿El planificador arma su grafo con `dependenciasEnEjecucion` (sin aristas de tipo puro)? Lo mira en `leerDependencias`. */
function aplicaElRecorte(fuente: string): boolean {
  const cuerpo = /function leerDependencias\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(fuente)?.[1] ?? "";
  return /\bdependenciasEnEjecucion\(/.test(cuerpo);
}

function problemas(aplica: boolean, registro: unknown): string[] {
  const lista =
    esObjeto(registro) && Array.isArray(registro["relajaciones"]) ? registro["relajaciones"] : [];
  const entrada = lista.find((e): e is Record<string, unknown> => esObjeto(e) && e["id"] === ID);
  if (aplica) {
    if (entrada === undefined) return [`el planificador recorta y no figura «${ID}».`];
    return entrada["estado"] === "VIGENTE"
      ? []
      : [`el planificador recorta y «${ID}» no está VIGENTE.`];
  }
  if (entrada !== undefined && entrada["estado"] !== "RESTAURADA") {
    return [`el planificador ya no recorta y «${ID}» no está marcada RESTAURADA.`];
  }
  return [];
}

const registro = (...relajaciones: object[]) => ({ relajaciones });
const VIGENTE = { id: ID, estado: "VIGENTE" };

describe("el plan de mutación sin aristas de tipo figura en el registro mientras se aplica", () => {
  it("aplicado con su entrada VIGENTE, o restaurado con la entrada RESTAURADA o sin entrada: sin problemas", () => {
    expect(problemas(true, registro(VIGENTE))).toEqual([]);
    expect(problemas(false, registro({ ...VIGENTE, estado: "RESTAURADA" }))).toEqual([]);
    expect(problemas(false, registro())).toEqual([]);
  });

  it("VIOLACIÓN: el planificador recorta y no hay entrada", () => {
    expect(problemas(true, registro())[0]).toContain("no figura");
    expect(problemas(true, {})[0]).toContain("no figura");
  });

  it("VIOLACIÓN: el planificador recorta y la entrada está RESTAURADA", () => {
    expect(problemas(true, registro({ ...VIGENTE, estado: "RESTAURADA" }))[0]).toContain(
      "no está VIGENTE",
    );
  });

  it("VIOLACIÓN: se volvió al grafo completo y la entrada sigue VIGENTE", () => {
    expect(problemas(false, registro(VIGENTE))[0]).toContain("no está marcada RESTAURADA");
  });

  it("el recorte se reconoce solo dentro de leerDependencias", () => {
    const con =
      "function leerDependencias(raiz, modulos) {\n  return f(dependenciasEnEjecucion(modulos, x));\n}\n";
    const sin =
      "function leerDependencias(raiz, modulos) {\n  return f(dependenciasDelGrafo(modulos));\n}\n";
    expect(aplicaElRecorte(con)).toBe(true);
    expect(aplicaElRecorte(sin)).toBe(false);
    expect(aplicaElRecorte("// dependenciasEnEjecucion(x)\nfunction otra() {}\n")).toBe(false);
    expect(aplicaElRecorte("")).toBe(false);
  });

  it("el repositorio real: lo que hace el planificador coincide con el registro", () => {
    const fuente = readFileSync(join(RAIZ, "arquitectura/planificar-mutacion.cjs"), "utf8");
    const registroReal: unknown = JSON.parse(
      readFileSync(join(RAIZ, "arquitectura/deuda/relajaciones-de-pruebas.json"), "utf8"),
    );
    expect(aplicaElRecorte(fuente)).toBe(true);
    expect(problemas(aplicaElRecorte(fuente), registroReal)).toEqual([]);
  });
});
