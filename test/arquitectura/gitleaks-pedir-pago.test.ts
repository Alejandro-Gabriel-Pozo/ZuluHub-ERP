import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * La excepción de gitleaks del recorrido de pedir el pago vale para una regla, un archivo y dos commits. Falla que previene: que se ensanche (otra ruta, un directorio, sin commit) y un secreto real nuevo pase sin marcarse.
 * LÍMITE: lee el texto de `.gitleaks.toml`; que gitleaks aplique la excepción lo comprueba el job de Seguridad del CI con el historial completo.
 */
const REAL = readFileSync(join(import.meta.dirname, "../../.gitleaks.toml"), "utf8");

const ESPERADO = [
  'condition = "AND"',
  'targetRules = ["generic-api-key"]',
  'commits = ["36fe0cdbc3ecf79451f42075f72f976917e4f6e3", "398cd78c7415a0881e0f64c44d436e9920f700eb"]',
  "paths = [",
  String.raw`  '''^test/recorrido/compras-pedir-pago\.recorrido\.ts$''',`,
  "]",
];

/** Las líneas (sin comentarios ni vacías) de cada excepción que nombra el recorrido, sin su descripción. */
const excepciones = (toml: string): string[][] =>
  toml
    .split(/^\[\[allowlists\]\]$/m)
    .slice(1)
    .filter((bloque) => bloque.includes("compras-pedir-pago"))
    .map((bloque) =>
      (bloque.split(/^\[\[/m)[0] ?? "")
        .split("\n")
        .filter((l) => l !== "" && !l.startsWith("#") && !l.startsWith("description")),
    );

const cumple = (toml: string): boolean =>
  JSON.stringify(excepciones(toml)) === JSON.stringify([ESPERADO]);

describe("la excepción de gitleaks del recorrido de pedir el pago es angosta", () => {
  it("lo real cumple: una regla, un archivo y dos commits, sin valores", () => {
    expect(cumple(REAL)).toBe(true);
  });

  it.each([
    ["sacar los commits", /^commits = \["36fe.*\n/m, ""],
    [
      "sumar un directorio",
      /(compras-pedir-pago\\\.recorrido\\\.ts\$''',\n)/,
      "$1  '''^test/.*$''',\n",
    ],
    [
      "pasar a OR",
      /(condition = )"AND"(\ntargetRules = \["generic-api-key"\]\ncommits = \["36fe)/,
      '$1"OR"$2',
    ],
  ])("violación inyectada, %s: falla", (_, de, a) => {
    const roto = REAL.replace(de, a);
    expect(roto).not.toBe(REAL);
    expect(cumple(roto)).toBe(false);
  });
});
