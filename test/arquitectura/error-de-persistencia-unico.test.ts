import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { copiasDelGuard, RUTA_DE_LA_DUENA_DEL_GUARD } from "./error-de-persistencia-unico-apoyo";

/**
 * Regla «el guard de `ErrorDePersistencia` vive una vez» (CLAUDE.md, «Una regla, un lugar»; pedido del 18/12/2026 de la auditoría de
 * invariantes). Había 24 copias del mismo predicado, una por módulo, y la de `produccion` devolvía `boolean` en vez de un type guard,
 * así que el compilador no estrechaba el error. Previene: que un módulo escriba su propia versión y se desvíe (p. ej. sin el chequeo
 * de `null`, o devolviendo `boolean`). Cada caso trae su violación inyectada.
 */
const RAIZ = join(import.meta.dirname, "../..");
const archivosHoy: ReadonlyMap<string, string> = new Map(
  [...globSync("{src,apps}/**/*.{ts,tsx}", { cwd: RAIZ })]
    .filter((ruta) => !ruta.includes("node_modules") && !ruta.includes("/.next/"))
    .map((ruta) => [ruta.replaceAll("\\", "/"), readFileSync(join(RAIZ, ruta), "utf8")]),
);

describe("guard de ErrorDePersistencia: el repositorio real", () => {
  it("ningún archivo de src/ ni apps/ escribe su propia copia", () => {
    expect(copiasDelGuard(archivosHoy)).toEqual([]);
  });

  it("la dueña existe y exporta el guard", () => {
    expect(archivosHoy.get(RUTA_DE_LA_DUENA_DEL_GUARD)).toContain(
      "export function esErrorDePersistencia(",
    );
  });
});

describe("guard de ErrorDePersistencia: el analizador (violación inyectada por caso)", () => {
  const sola = (texto: string) => new Map([["src/modulos/x/casos-de-uso/comun.ts", texto]]);

  it("una función local con `error is ErrorDePersistencia` falla", () => {
    expect(
      copiasDelGuard(
        sola(
          `function esErrorDePersistencia(error: unknown): error is ErrorDePersistencia {\n  return true;\n}`,
        ),
      ),
    ).toEqual([expect.stringContaining("comun.ts: escribe su propia copia")]);
  });

  it("la flecha en mayúsculas con el predicado a mano falla", () => {
    expect(
      copiasDelGuard(
        sola(
          `const ES_ERROR_DE_PERSISTENCIA = (error: unknown): boolean =>\n  typeof error === "object" && error !== null && "tipo" in error;`,
        ),
      ),
    ).toHaveLength(1);
  });

  it("el predicado partido en varias líneas y sobre `resultado.error` falla", () => {
    expect(
      copiasDelGuard(
        sola(
          `  typeof resultado.error === "object" &&\n  resultado.error !== null &&\n  "tipo" in resultado.error &&`,
        ),
      ),
    ).toHaveLength(1);
  });

  it("importar el guard no es una copia", () => {
    expect(
      copiasDelGuard(
        sola(`import { esErrorDePersistencia } from "../../../puertos/transacciones";`),
      ),
    ).toEqual([]);
  });

  it("la dueña y las pruebas no cuentan", () => {
    const copia = `function f(e: unknown): e is ErrorDePersistencia { return true; }`;
    expect(copiasDelGuard(new Map([[RUTA_DE_LA_DUENA_DEL_GUARD, copia]]))).toEqual([]);
    expect(copiasDelGuard(new Map([["src/x/a.test.ts", copia]]))).toEqual([]);
  });
});
