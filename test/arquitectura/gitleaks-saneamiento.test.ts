import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * La excepción de gitleaks de las pruebas de saneamiento de ARCA vale solo para un archivo y dos valores de juguete EXACTOS. Falla que previene: que un patrón abierto (como el anterior, «todo lo que empiece con
 * la cabecera de clave privada») deje pasar una clave de verdad escrita en ese archivo.
 * LÍMITE: lee el texto de `.gitleaks.toml`; que gitleaks aplique la excepción lo comprueba el job de Seguridad del CI con el historial completo.
 */
const RAIZ = join(import.meta.dirname, "../..");
const REAL = readFileSync(join(RAIZ, ".gitleaks.toml"), "utf8");
const PRUEBA = readFileSync(join(RAIZ, "src/adaptadores/arca/saneamiento.test.ts"), "utf8");

const RUTA = String.raw`^src/adaptadores/arca/saneamiento\.test\.ts$`;
const COMMIT = "951267160345cfaeac05db0504d377c1716cbed7";
/** La cabecera y el pie se arman en ejecución: escritos de corrido, gitleaks marca este mismo archivo (pasó, y puso en rojo el escaneo de todas las ramas). */
const INICIO = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
const FIN = ["-----END", "PRIVATE KEY-----"].join(" ");
const PEM = `^${INICIO}${String.raw`\\n\$\{n\}\\n`}${FIN}`;
/** Lo permitido sobre ese archivo, excepción por excepción y en orden. */
const ESPERADO = [
  {
    rutas: [RUTA],
    valores: ["^SECRETO-0123456789$"],
    commits: [] as string[],
    reglas: [] as string[],
  },
  { rutas: [RUTA], valores: [PEM], commits: [COMMIT], reglas: ["private-key"] },
];

/** Las excepciones cuyas rutas nombran el archivo de saneamiento. */
function excepciones(toml: string) {
  return toml
    .split(/^\[\[allowlists\]\]$/m)
    .slice(1)
    .map((b) => {
      const bloque = b.split(/^\[\[/m)[0] ?? "";
      const lista = (clave: string, comilla: string) =>
        [
          ...(
            new RegExp(`^${clave} = \\[([\\s\\S]*?)\\](?=\\n|$)`, "m").exec(bloque)?.[1] ?? ""
          ).matchAll(new RegExp(`${comilla}([^\\n]*?)${comilla}(?=,|\\s|$)`, "g")),
        ].map((m) => m[1] ?? "");
      const bloqueDe = (clave: string) =>
        [
          ...(
            new RegExp(`^${clave} = \\[\\n([\\s\\S]*?)^\\]$`, "m").exec(bloque)?.[1] ?? ""
          ).matchAll(/'''([^\n]*)'''/g),
        ].map((m) => m[1] ?? "");
      return {
        rutas: bloqueDe("paths"),
        valores: bloqueDe("regexes"),
        commits: lista("commits", '"'),
        reglas: lista("targetRules", '"'),
        conAnd: /^condition = "AND"$/m.test(bloque),
      };
    })
    .filter((e) => e.rutas.some((r) => r.includes("saneamiento") || r.startsWith("^src/.")));
}

const cumple = (toml: string): boolean =>
  JSON.stringify(excepciones(toml)) ===
  JSON.stringify(ESPERADO.map((e) => ({ ...e, conAnd: true })));

describe("las excepciones de gitleaks del saneamiento de ARCA siguen angostas", () => {
  it("lo real cumple: un archivo, el valor de juguete exacto y el PEM de juguete atado a su commit", () => {
    expect(cumple(REAL)).toBe(true);
  });

  it("el bloque de juguete aceptado es el que está escrito en la prueba", () => {
    const desde = PRUEBA.indexOf(`${INICIO}${String.raw`\n${"$"}{n}`}`);
    expect(desde).toBeGreaterThan(0);
    expect(new RegExp(PEM).test(PRUEBA.slice(desde))).toBe(true);
  });

  it("una clave con contenido no entra en la excepción", () => {
    const cuerpo = "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC".repeat(4);
    const clave = `${INICIO}\n${cuerpo}\n${FIN}`;
    expect(new RegExp(PEM).test(clave)).toBe(false);
  });

  describe("violaciones inyectadas", () => {
    const linea = `'''${PEM}''',`;

    it.each([
      ["volver al patrón abierto", linea, `'''(?s)^${INICIO}.*$''',`],
      ["sacar el commit", `commits = ["${COMMIT}"]\n`, ""],
      ["sumar otra ruta", `'''${RUTA}''',`, `'''${RUTA}''',\n  '''^src/.*$''',`],
    ])("%s, falla", (_, de, a) => {
      expect(REAL).toContain(de);
      expect(cumple(REAL.replace(de, a))).toBe(false);
    });
  });
});
