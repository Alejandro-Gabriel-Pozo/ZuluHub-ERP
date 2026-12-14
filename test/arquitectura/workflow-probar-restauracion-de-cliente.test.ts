import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `probar-restauracion-de-cliente.yml`: prueba de verdad de una copia de seguridad de `cliente-hdn` (bajarla de R2, descifrarla, restaurarla
 * en un `postgres:18` descartable del runner y comparar con su manifiesto). A diferencia de `respaldar-cliente.yml`, este workflow NO tiene
 * la cadena del dueño ni habla con Neon: por eso no necesita la excepción de `CLAUDE.md`. Previene: que una prueba de restauración termine
 * usando la cadena de Neon por error (dejaría de ser «sin tocar producción»), que se restaure sin comprobar el sha-256 primero, o que corra
 * programada.
 */

const ARCHIVO = readFileSync(
  join(import.meta.dirname, "../../.github/workflows/probar-restauracion-de-cliente.yml"),
  "utf8",
);

const sinComentarios = (texto: string) =>
  texto
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");

function textoDeLosRun(texto: string): string {
  const salida: string[] = [];
  const lineas = sinComentarios(texto).split("\n");
  for (let i = 0; i < lineas.length; i += 1) {
    const linea = lineas[i] as string;
    const m = /^(\s*)run:(.*)$/.exec(linea);
    if (m === null) continue;
    const sangria = (m[1] as string).length;
    salida.push(linea);
    if ((m[2] as string).trim() === "|") {
      for (let j = i + 1; j < lineas.length; j += 1) {
        const siguiente = lineas[j] as string;
        if (siguiente.trim() !== "" && siguiente.length - siguiente.trimStart().length <= sangria)
          break;
        salida.push(siguiente);
      }
    }
  }
  return salida.join("\n");
}

const CODIGOS = new Set<string>();

function problemasDe(texto: string): string[] {
  const limpio = sinComentarios(texto);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };

  exigir(
    "solo-workflow-dispatch",
    JSON.stringify(
      texto.slice(texto.indexOf("on:\n"), texto.indexOf("\npermissions:")).match(/^ {2}[a-z_]+:/gm),
    ) === '["  workflow_dispatch:"]',
  );
  exigir("solo-desde-main", /"\$REF" != "refs\/heads\/main"/.test(limpio));
  exigir(
    "environment-del-cliente-con-revisor",
    /^ {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}$/m.test(limpio),
  );
  exigir(
    "ambiente-es-la-lista-cerrada-de-un-cliente",
    JSON.stringify([...limpio.matchAll(/^ {10}- (\S+)$/gm)].map((m) => m[1])) === '["cliente-hdn"]',
  );

  // Lo que distingue a este workflow de `respaldar-cliente.yml`: nunca la cadena del dueño ni Neon.
  exigir(
    "sin-cadena-del-dueno-ni-neon",
    !/PEDERNAL_DB_DUENO_DIRECTA|NEON_API_KEY|NEON_PROJECT_ID|console\.neon\.tech|neonctl/.test(
      limpio,
    ),
  );
  // `npm run migrar -- --ver` corre, pero contra el descartable local, nunca contra una cadena que venga de un secreto.
  exigir(
    "migrar-ver-contra-el-descartable-local",
    /npm run migrar -- --ver/.test(limpio) &&
      /PEDERNAL_DB_MIGRACIONES: "postgresql:\/\/postgres:[^@]+@127\.0\.0\.1:5543\/hdn_control"/.test(
        limpio,
      ),
  );

  exigir(
    "sha256-antes-de-descifrar",
    /sha_esperado=.*sha256_del_archivo_cifrado/.test(limpio) &&
      /"\$sha_esperado" != "\$sha_bajado"/.test(limpio) &&
      /exit 1/.test(limpio),
  );

  exigir("sin-set-x", !/\bset -[a-z]*x[a-z]*\b/.test(limpio));
  exigir(
    "secretos-solo-en-env-nunca-en-run",
    !/secrets\.|vars\.PEDERNAL_R2/.test(textoDeLosRun(texto)),
  );

  const usadas = [...limpio.matchAll(/uses: (\S+)/g)];
  exigir(
    "acciones-fijadas-por-sha",
    usadas.length > 0 && usadas.every((m) => /@[0-9a-f]{40}$/.test(m[1] as string)),
  );
  exigir("checkout-sin-credenciales", /persist-credentials: false/.test(limpio));
  exigir("npm-ci-sin-scripts", /npm ci --omit=dev --ignore-scripts/.test(limpio));

  exigir(
    "limpieza-del-descartable-corre-siempre",
    /name: Limpiar el postgres:18 descartable[^\n]*\n\s+if: always\(\)/.test(limpio),
  );

  return problemas;
}

const VIOLACIONES: Array<[string, (t: string) => string]> = [
  [
    "solo-workflow-dispatch",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  schedule:\n  workflow_dispatch:"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace("environment: ${{ needs.validar.outputs.ambiente }}", "environment: produccion"),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-un-cliente",
    (t) => t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - preview\n"),
  ],
  [
    "sin-cadena-del-dueno-ni-neon",
    (t) =>
      t.replace(
        "PEDERNAL_RESPALDO_FRASE: ${{ secrets.PEDERNAL_RESPALDO_FRASE }}\n          PEDERNAL_R2_ACCESS_KEY_ID",
        "PEDERNAL_RESPALDO_FRASE: ${{ secrets.PEDERNAL_RESPALDO_FRASE }}\n          X: ${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n          PEDERNAL_R2_ACCESS_KEY_ID",
      ),
  ],
  [
    "migrar-ver-contra-el-descartable-local",
    (t) =>
      t.replace(
        'PEDERNAL_DB_MIGRACIONES: "postgresql://postgres:pedernal_descartable@127.0.0.1:5543/hdn_control"',
        "PEDERNAL_DB_MIGRACIONES: ${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}",
      ),
  ],
  [
    "sha256-antes-de-descifrar",
    (t) =>
      t.replace(
        'if [ -z "$sha_esperado" ] || [ "$sha_esperado" != "$sha_bajado" ]; then',
        "if false; then",
      ),
  ],
  ["sin-set-x", (t) => t.replace("set -eu\n          mkdir", "set -eux\n          mkdir")],
  [
    "secretos-solo-en-env-nunca-en-run",
    (t) =>
      t.replace(
        "aws s3api list-objects-v2",
        'echo "${{ secrets.PEDERNAL_RESPALDO_FRASE }}"\n          aws s3api list-objects-v2',
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v7"),
  ],
  [
    "checkout-sin-credenciales",
    (t) => t.replace("persist-credentials: false", "persist-credentials: true"),
  ],
  ["npm-ci-sin-scripts", (t) => t.replace("npm ci --omit=dev --ignore-scripts", "npm ci")],
  [
    "limpieza-del-descartable-corre-siempre",
    (t) =>
      t.replace(
        "name: Limpiar el postgres:18 descartable (corre siempre, haya pasado o no la prueba)\n        if: always()",
        "name: Limpiar el postgres:18 descartable (corre siempre, haya pasado o no la prueba)\n        if: success()",
      ),
  ],
];

describe("workflow probar-restauracion-de-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDe(ARCHIVO)).toEqual([]);
  });

  it.each(VIOLACIONES)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(ARCHIVO);
    expect(roto, codigo).not.toBe(ARCHIVO);
    expect(problemasDe(roto)).toContain(codigo);
  });

  it("toda propiedad evaluada tiene su violación inyectada", () => {
    const cubiertos = new Set(VIOLACIONES.map(([c]) => c));
    for (const codigo of CODIGOS) {
      expect(cubiertos.has(codigo), codigo).toBe(true);
    }
  });
});
