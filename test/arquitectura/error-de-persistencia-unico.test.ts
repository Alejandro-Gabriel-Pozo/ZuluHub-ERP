import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * REGLA (CLAUDE.md «Una regla, un lugar»): reconocer un `ErrorDePersistencia` se define UNA vez, `esErrorDePersistencia`, junto al tipo, en `src/puertos/transacciones.ts`;
 * quien traduce o mira errores de la base la importa. Falla si otro archivo de `src` o `apps` (pruebas aparte) declara una función o constante que decida
 * «es un error de la base» por su campo `tipo` (con ese nombre, con `ES_ERROR_DE_PERSISTENCIA`, o como predicado de tipo `<x> is ErrorDePersistencia`), o si repite a mano
 * `"tipo" in <error>` precedido de `typeof … === "object"` (la forma sin chequeo de `null`, que lanza `TypeError` con un `null`).
 * Previene: 23 copias del mismo duck typing (14 `esErrorDePersistencia`, 9 `ES_ERROR_DE_PERSISTENCIA`; medido el 18/12/2026) y 8 lecturas a mano, 7 de ellas sin el chequeo de `null`.
 * Qué NO ve: una copia con otro nombre que no sea predicado de tipo ni use `"tipo" in`.
 */

const RAIZ = join(import.meta.dirname, "../..");
const FUENTE = "src/puertos/transacciones.ts";
const DECLARACION =
  /\b(?:function|const|let|var)\s+(?:esErrorDePersistencia|ES_ERROR_DE_PERSISTENCIA)\b|\b\w+ is ErrorDePersistencia\b/;
const A_MANO = /typeof\s+[\w.]+\s*(?:===\s*"object"|!==\s*"object")[\s\S]{0,40}?"tipo"\s+in\s/;

export function copiasDeEsErrorDePersistencia(archivos: ReadonlyMap<string, string>): string[] {
  return [...archivos]
    .filter(([ruta, texto]) => ruta !== FUENTE && (DECLARACION.test(texto) || A_MANO.test(texto)))
    .map(([ruta]) => ruta)
    .sort();
}

function codigo(): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const carpeta of ["src", "apps"]) {
    for (const r of readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: "utf8" })) {
      if (r.split("/").some((p) => p === "node_modules" || p === ".next")) continue;
      if (!/\.(tsx?|mts|cts)$/.test(r) || r.endsWith(".d.ts") || /\.test\.tsx?$/.test(r)) continue;
      mapa.set(`${carpeta}/${r}`, readFileSync(join(RAIZ, carpeta, r), "utf8"));
    }
  }
  return mapa;
}

describe("esErrorDePersistencia: una sola definición", () => {
  it("existe en la fuente (la regla no pasa en vacío)", () => {
    expect(readFileSync(join(RAIZ, FUENTE), "utf8")).toMatch(
      /export function esErrorDePersistencia\(/,
    );
  });

  it("ningún otro archivo la vuelve a declarar ni repite su lectura", () => {
    expect(copiasDeEsErrorDePersistencia(codigo())).toEqual([]);
  });

  it.each([
    ["función local", "function esErrorDePersistencia(e: unknown) { return true; }"],
    ["función exportada", "export function esErrorDePersistencia(e: unknown) { return true; }"],
    ["constante flecha", "const esErrorDePersistencia = (e: unknown) => true;"],
    ["constante en mayúsculas", "const ES_ERROR_DE_PERSISTENCIA = (e: unknown): boolean => true;"],
    [
      "predicado de tipo con otro nombre",
      "const esDeLaBase = (e: unknown): e is ErrorDePersistencia => true;",
    ],
    [
      "predicado de tipo con otro nombre y `error`",
      "const esDeLaBase = (error: unknown): error is ErrorDePersistencia => true;",
    ],
    ["lectura a mano sin null", 'if (typeof error === "object" && "tipo" in error) {}'],
    [
      "lectura a mano en varias líneas",
      'typeof resultado.error === "object" &&\n  "tipo" in resultado.error &&',
    ],
  ])("violación inyectada: %s", (_forma, texto) => {
    const archivos = new Map([
      [FUENTE, "export function esErrorDePersistencia() {}"],
      ["src/modulos/x/casos-de-uso/traducir.ts", texto],
    ]);
    expect(copiasDeEsErrorDePersistencia(archivos)).toEqual([
      "src/modulos/x/casos-de-uso/traducir.ts",
    ]);
  });

  it("importarla o usarla no es declararla", () => {
    const archivos = new Map([
      [
        "src/modulos/x/casos-de-uso/traducir.ts",
        'import { esErrorDePersistencia } from "p";\nif (!esErrorDePersistencia(e)) return;',
      ],
    ]);
    expect(copiasDeEsErrorDePersistencia(archivos)).toEqual([]);
  });
});
