import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `respaldar-cliente.yml` (séptimo flujo de un cliente con base propia; excepción nueva de `CLAUDE.md`, pendiente el «mergeá» del dueño):
 * copia de seguridad de SOLO LECTURA de la base de `cliente-hdn`. Candados de `PR-ARCH-copias-de-seguridad-DISENO.md` §2.3, una violación
 * inyectada por cada uno. Lee el texto del archivo (no hay un lector de YAML entre las dependencias); `zizmor` (job «flujos» del CI) revisa
 * el resto. Previene: que este workflow, el único de un cliente que lee TODA la base con la cadena del dueño, se use alguna vez para migrar,
 * para hablar con la API de Neon, para escribir contra el origen, para correr solo (programado) o para imprimir un secreto.
 */

const CARPETA = join(import.meta.dirname, "../../.github/workflows");
const ARCHIVO = readFileSync(join(CARPETA, "respaldar-cliente.yml"), "utf8");

const sinComentarios = (texto: string) =>
  texto
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");

/** Las líneas `run:` (y su bloque) de todos los pasos: ahí no puede haber `${{ secrets… }}` ni `${{ … }}` sueltos. */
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

/** Los únicos dos workflows a los que §2.3-8 permite nombrar los secretos y variables de R2 y la frase. */
const CON_SECRETOS_DE_RESPALDO = ["respaldar-cliente.yml", "probar-restauracion-de-cliente.yml"];

const CODIGOS = new Set<string>();

function problemasDe(texto: string, todos: Record<string, string>): string[] {
  const limpio = sinComentarios(texto);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };

  // §2.3-1: ni schedule, ni push, ni workflow_run.
  const dentroDeOn = texto.slice(texto.indexOf("on:\n"), texto.indexOf("\npermissions:"));
  exigir(
    "solo-workflow-dispatch",
    JSON.stringify(dentroDeOn.match(/^ {2}[a-z_]+:/gm)) === '["  workflow_dispatch:"]',
  );

  // §2.3-2: solo main, Environment del cliente con revisor, lista cerrada de un cliente.
  exigir("solo-desde-main", /"\$REF" != "refs\/heads\/main"/.test(limpio));
  exigir(
    "environment-del-cliente-con-revisor",
    /^ {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}$/m.test(limpio),
  );
  exigir(
    "ambiente-es-la-lista-cerrada-de-un-cliente",
    JSON.stringify([...limpio.matchAll(/^ {10}- (\S+)$/gm)].map((m) => m[1])) === '["cliente-hdn"]',
  );

  // §2.3-3: nunca la clave de la API de Neon.
  exigir("sin-neon-api-key", !/NEON_API_KEY|NEON_PROJECT_ID/.test(limpio));

  // §2.3-4: solo lectura contra el ORIGEN (todo lo que pasa ANTES de abrir el postgres:18 descartable).
  const hastaRestaurar = limpio.slice(0, limpio.indexOf("Restaurar en un postgres:18 descartable"));
  exigir(
    "sin-escrituras-contra-el-origen",
    !/\bINSERT INTO\b|\bUPDATE \w|\bDELETE FROM\b|\bTRUNCATE\b|\bCREATE (ROLE|DATABASE|TABLE)\b|\bDROP (ROLE|DATABASE|TABLE)\b|\bGRANT \w|\bREVOKE \w/i.test(
      hastaRestaurar,
    ),
  );
  exigir("sin-enable-row-security", !/--enable-row-security/.test(limpio));
  exigir(
    "guardia-de-rol-y-row-security",
    /rolbypassrls/.test(limpio) && /SHOW row_security/.test(limpio),
  );
  exigir(
    "foto-exportada-repeatable-read-read-only",
    /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/.test(limpio) &&
      /pg_export_snapshot/.test(limpio),
  );

  // §2.3-5: ningún secreto se imprime.
  exigir("sin-set-x", !/\bset -[a-z]*x[a-z]*\b/.test(limpio));
  exigir(
    "secretos-solo-en-env-nunca-en-run",
    !/secrets\.|vars\.PEDERNAL_R2/.test(textoDeLosRun(texto)),
  );

  // §2.3-6: acciones de terceros fijadas por SHA.
  const usadas = [...limpio.matchAll(/uses: (\S+)/g)];
  exigir(
    "acciones-fijadas-por-sha",
    usadas.length > 0 && usadas.every((m) => /@[0-9a-f]{40}$/.test(m[1] as string)),
  );

  // §2.3-7: mismo grupo de concurrencia que `migrar.yml`.
  exigir(
    "comparte-el-grupo-de-migrar",
    /group: migrar-\$\{\{ inputs\.ambiente \}\}/.test(limpio) &&
      /cancel-in-progress: false/.test(limpio),
  );

  // §2.3-8: ningún OTRO workflow nombra los secretos de R2 ni la frase (mirado sobre TODOS los archivos, no solo este).
  const SECRETOS_DE_RESPALDO = [
    "PEDERNAL_RESPALDO_FRASE",
    "PEDERNAL_R2_ACCESS_KEY_ID",
    "PEDERNAL_R2_SECRET_ACCESS_KEY",
    "PEDERNAL_R2_CUENTA",
    "PEDERNAL_R2_BUCKET",
  ];
  const otrosQueLosNombran = Object.entries(todos)
    .filter(([nombre]) => !CON_SECRETOS_DE_RESPALDO.includes(nombre))
    .filter(([, contenido]) =>
      SECRETOS_DE_RESPALDO.some((s) => sinComentarios(contenido).includes(s)),
    )
    .map(([nombre]) => nombre);
  exigir("secretos-de-respaldo-solo-en-sus-dos-workflows", otrosQueLosNombran.length === 0);

  // Fail closed: si la restauración de control no coincide, no cifra ni sube nada.
  exigir(
    "falla-cerrado-si-no-coincide",
    /echo "::error::La restauración de control NO coincide[\s\S]*?exit 1/.test(limpio),
  );
  exigir(
    "cifrado-y-subida-solo-si-no-es-duplicado",
    /name: Armar el manifiesto final, empaquetar y cifrar[^\n]*\n\s+if: steps\.identidad\.outputs\.ya_existe != 'true'/.test(
      limpio,
    ),
  );
  exigir(
    "manifiesto-cifrado-se-controla-descifrando",
    /--decrypt --output "\$NOMBRE_BASE\.tar\.descifrado"/.test(limpio) &&
      /cmp -s "\$NOMBRE_BASE\.tar" "\$NOMBRE_BASE\.tar\.descifrado"/.test(limpio),
  );

  return problemas;
}

function leerTodos(): Record<string, string> {
  const archivos: Record<string, string> = {};
  for (const nombre of readdirSync(CARPETA).filter((n) => /\.ya?ml$/.test(n))) {
    archivos[nombre] = readFileSync(join(CARPETA, nombre), "utf8");
  }
  return archivos;
}

const VIOLACIONES: Array<[string, (t: string) => string]> = [
  [
    "solo-workflow-dispatch",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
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
    "sin-neon-api-key",
    (t) =>
      t.replace(
        "PEDERNAL_DB_MIGRACIONES: ${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n\n      - name: Exportar la foto",
        "PEDERNAL_DB_MIGRACIONES: ${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n          X: ${{ secrets.NEON_API_KEY }}\n\n      - name: Exportar la foto",
      ),
  ],
  [
    "sin-escrituras-contra-el-origen",
    (t) =>
      t.replace(
        'evade=$(psql "$PEDERNAL_DB_MIGRACIONES"',
        'psql "$PEDERNAL_DB_MIGRACIONES" -c "INSERT INTO x values (1)"; evade=$(psql "$PEDERNAL_DB_MIGRACIONES"',
      ),
  ],
  [
    "sin-enable-row-security",
    (t) =>
      t.replace(
        "--format=custom --no-owner --file=/respaldo/base.dump",
        "--format=custom --no-owner --enable-row-security --file=/respaldo/base.dump",
      ),
  ],
  ["guardia-de-rol-y-row-security", (t) => t.replace(/rolbypassrls/g, "x")],
  [
    "foto-exportada-repeatable-read-read-only",
    (t) => t.replace("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;", "BEGIN;"),
  ],
  ["sin-set-x", (t) => t.replace("set -eu\n          mkdir", "set -eux\n          mkdir")],
  [
    "secretos-solo-en-env-nunca-en-run",
    (t) =>
      t.replace(
        'evade=$(psql "$PEDERNAL_DB_MIGRACIONES"',
        'echo "${{ secrets.PEDERNAL_RESPALDO_FRASE }}"; evade=$(psql "$PEDERNAL_DB_MIGRACIONES"',
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/upload-artifact@[0-9a-f]{40}/, "actions/upload-artifact@v5"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: respaldar"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("cancel-in-progress: false", "cancel-in-progress: true"),
  ],
  [
    "falla-cerrado-si-no-coincide",
    (t) =>
      t.replace(
        'echo "::error::La restauración de control NO coincide con la foto original. No se cifra ni se sube nada."\n            diff <(jq -S .tablas canonical.json) <(jq -S .tablas canonical_restaurado.json) || true\n            exit 1',
        'echo "no coincide, pero sigue"',
      ),
  ],
  [
    "cifrado-y-subida-solo-si-no-es-duplicado",
    (t) =>
      t.replace(
        "if: steps.identidad.outputs.ya_existe != 'true'\n        shell: bash\n        run: |\n          set -eu\n          cd \"$RUNNER_TEMP/respaldo\"\n          jq --arg hora",
        'shell: bash\n        run: |\n          set -eu\n          cd "$RUNNER_TEMP/respaldo"\n          jq --arg hora',
      ),
  ],
  [
    "manifiesto-cifrado-se-controla-descifrando",
    (t) =>
      t.replace(
        /gpg --batch --yes --pinentry-mode loopback --passphrase-fd 0 \\\n {12}--decrypt --output "\$NOMBRE_BASE\.tar\.descifrado"[\s\S]*?rm -f "\$NOMBRE_BASE\.tar\.descifrado"\n/,
        "",
      ),
  ],
];

describe("workflow respaldar-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDe(ARCHIVO, leerTodos())).toEqual([]);
  });

  it.each(VIOLACIONES)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(ARCHIVO);
    expect(roto, codigo).not.toBe(ARCHIVO);
    const todos = { ...leerTodos(), "respaldar-cliente.yml": roto };
    expect(problemasDe(roto, todos)).toContain(codigo);
  });

  it("secretos-de-respaldo-solo-en-sus-dos-workflows: un workflow ajeno que los nombre también falla", () => {
    const todos = leerTodos();
    todos["otro.yml"] =
      "jobs:\n  x:\n    steps:\n      - run: echo ${{ secrets.PEDERNAL_RESPALDO_FRASE }}\n";
    expect(problemasDe(ARCHIVO, todos)).toContain("secretos-de-respaldo-solo-en-sus-dos-workflows");
  });

  it("toda propiedad evaluada tiene su violación inyectada", () => {
    const cubiertos = new Set(VIOLACIONES.map(([c]) => c));
    for (const codigo of CODIGOS) {
      // Cubierta por su propia prueba, con la lista completa de workflows (no por VIOLACIONES, que solo rompe este archivo).
      if (codigo === "secretos-de-respaldo-solo-en-sus-dos-workflows") continue;
      expect(cubiertos.has(codigo), codigo).toBe(true);
    }
  });
});
