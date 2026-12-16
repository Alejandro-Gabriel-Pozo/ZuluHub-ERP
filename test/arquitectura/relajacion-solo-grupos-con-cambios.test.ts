import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El recorte de la mutación en un PR (solo los grupos con algo propio cambiado; el resto queda para la nocturna de `main`) es una relajación del CI: tiene que figurar VIGENTE en
 * `arquitectura/deuda/relajaciones-de-pruebas.json` mientras `principal` la pida, y a la inversa. Cada caso es una violación inyectada. Previene: que el recorte quede encendido o apagado sin que nadie lo sepa.
 */

const RAIZ = join(import.meta.dirname, "..", "..");
const ID = "mutacion-solo-grupos-con-cambios";

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

/** ¿`principal` le pide el recorte a `planificar` (`recortar: true`)? */
function aplicaElRecorte(fuente: string): boolean {
  const cuerpo = /function principal\(\)\s*\{([\s\S]*?)\n\}/.exec(fuente)?.[1] ?? "";
  return /\brecortar:\s*true\b/.test(cuerpo);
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

describe("el recorte por grupo propio figura en el registro mientras se aplica", () => {
  it("aplicado con su entrada VIGENTE, o apagado con la entrada RESTAURADA o sin entrada: sin problemas", () => {
    expect(problemas(true, registro(VIGENTE))).toEqual([]);
    expect(problemas(false, registro({ ...VIGENTE, estado: "RESTAURADA" }))).toEqual([]);
    expect(problemas(false, registro())).toEqual([]);
  });

  it("VIOLACIÓN: el planificador recorta y no hay entrada, o está RESTAURADA", () => {
    expect(problemas(true, registro())[0]).toContain("no figura");
    expect(problemas(true, {})[0]).toContain("no figura");
    expect(problemas(true, registro({ ...VIGENTE, estado: "RESTAURADA" }))[0]).toContain(
      "no está VIGENTE",
    );
  });

  it("VIOLACIÓN: se apagó el recorte y la entrada sigue VIGENTE", () => {
    expect(problemas(false, registro(VIGENTE))[0]).toContain("no está marcada RESTAURADA");
  });

  it("el recorte se reconoce solo dentro de principal", () => {
    expect(aplicaElRecorte("function principal() {\n  f({ recortar: true });\n}\n")).toBe(true);
    expect(aplicaElRecorte("function principal() {\n  f({ recortar: false });\n}\n")).toBe(false);
    expect(aplicaElRecorte("function otra() {\n  f({ recortar: true });\n}\n")).toBe(false);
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
