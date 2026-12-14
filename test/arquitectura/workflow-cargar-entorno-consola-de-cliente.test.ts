import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLES_DE_LA_CONSOLA_DE_CLIENTE } from "../../src/adaptadores/postgres/consola-de-plataforma";
import { CLIENTES_CON_CONSOLA } from "../../src/adaptadores/vercel/consolas-de-clientes";

/**
 * `cargar-entorno-consola-de-cliente.yml` (octava excepción de CLAUDE.md, «Ninguna sesión escribe en la base production»; dueño, 14/12/2026, «Si»: consola de HDN de solo lectura):
 * usa la cadena DIRECTA del dueño de la base de un CLIENTE para dar o renovar login a dos roles e instalar una clave de contexto, y escribe en Vercel con un token propio.
 * Lo que se fija acá, con una VIOLACIÓN INYECTADA por cada propiedad:
 *  - el workflow: solo a mano, desde main, cliente de la lista cerrada, modos ver/aplicar con frase solo para aplicar, Environment del cliente, secretos de lista exacta y solo por `env:`,
 *    sin Neon, sin imprimir ni pasar valores, permisos mínimos, mismo grupo de concurrencia que `migrar.yml`, acciones fijadas, base al día antes de cargar, candado de host, un solo paso;
 *  - el código: los ÚNICOS roles a los que da login son `pedernal_plataforma_lectura` y `pedernal_autenticacion_plataforma` (nunca `pedernal_plataforma`, que se exige sin login), y la
 *    ÚNICA DDL de todo el camino es `ALTER ROLE … WITH LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` (lista exacta, como `rol-efimero-de-carga.test.ts`).
 * Previene: abrir el rol que escribe en la base de un cliente por la puerta de la consola de solo lectura, un secreto filtrado, o una DDL colada (crear o borrar roles, permisos).
 * Es una lectura del TEXTO (no hay lector de YAML entre las dependencias). Límites que NO ve: SQL armado con texto partido o venido de otro lado.
 */

const RAIZ = join(import.meta.dirname, "../..");
const LEER = (ruta: string) => readFileSync(join(RAIZ, ruta), "utf8");
const WORKFLOW = LEER(".github/workflows/cargar-entorno-consola-de-cliente.yml");
const SCRIPT = LEER("scripts/ejecutar-cargar-entorno-consola-de-cliente.ts");
const ADAPTADOR = LEER("src/adaptadores/postgres/consola-de-plataforma.ts");

const SECRETOS_PERMITIDOS = ["PEDERNAL_DB_DUENO_DIRECTA", "PEDERNAL_VERCEL_TOKEN_CONSOLA"];

const sinComentariosYaml = (texto: string) =>
  texto
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
const sinComentariosTs = (texto: string) =>
  texto
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");

/** El texto de un job (desde su cabecera hasta el siguiente job o el final). */
function jobDe(texto: string, job: string): string {
  const desde = texto.indexOf(`\n  ${job}:\n`);
  if (desde < 0) return "";
  const resto = texto.slice(desde + 1);
  const siguiente = resto.slice(1).search(/\n {2}[a-z_]+:\n/);
  return siguiente < 0 ? resto : resto.slice(0, siguiente + 1);
}

function pasosDe(texto: string): { nombre: string; texto: string }[] {
  return texto
    .split(/\n {6}- /)
    .slice(1)
    .map((bloque) => ({
      nombre: /name: (.+)/.exec(bloque)?.[1] ?? /uses: (\S+)/.exec(bloque)?.[1] ?? "",
      texto: bloque,
    }));
}

/** Las líneas dentro de los bloques `run: |` y `run: <una línea>` (lo que el shell ve). */
function cuerposDeRun(texto: string): string {
  const lineas = texto.split("\n");
  const cuerpos: string[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const m = /^(\s*)run:\s*(.*)$/.exec(lineas[i] ?? "");
    if (m === null) continue;
    if (m[2] !== "|" && m[2] !== "") {
      cuerpos.push(m[2] ?? "");
      continue;
    }
    const sangria = (m[1] ?? "").length;
    for (let j = i + 1; j < lineas.length; j++) {
      const l = lineas[j] ?? "";
      if (l.trim() !== "" && l.length - l.trimStart().length <= sangria) break;
      cuerpos.push(l);
    }
  }
  return cuerpos.join("\n");
}

const opciones = (texto: string, entrada: string) => {
  const bloque =
    new RegExp(`\\n {6}${entrada}:\\n(?:.*\\n)*?\\s+options:\\n((?:\\s+(?:- .*|#.*)\\n)+)`).exec(
      texto,
    )?.[1] ?? "";
  return bloque
    .split("\n")
    .map((l) => /^\s+- (\S+)$/.exec(l)?.[1])
    .filter((o): o is string => o !== undefined);
};

const CODIGOS = new Set<string>();

function problemasDelWorkflow(texto: string): string[] {
  const limpio = sinComentariosYaml(texto);
  const runs = cuerposDeRun(limpio);
  const validar = jobDe(limpio, "validar");
  const cargar = jobDe(limpio, "cargar");
  const pasos = pasosDe(cargar);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };

  exigir(
    "solo-a-mano",
    /\non:\n {2}workflow_dispatch:\n/.test(limpio) &&
      !/pull_request|push:|schedule:|workflow_run|repository_dispatch/.test(limpio),
  );
  exigir("desde-main", validar.includes('if [ "$REF" != "refs/heads/main" ]; then'));
  exigir(
    "ambiente-es-la-lista-cerrada-de-consolas",
    JSON.stringify(opciones(limpio, "ambiente")) === JSON.stringify(CLIENTES_CON_CONSOLA) &&
      /\n {12}\*\) echo "::error::Ambiente no permitido\."; exit 1 ;;\n/.test(validar),
  );
  exigir(
    "frase-por-cliente",
    CLIENTES_CON_CONSOLA.every((c) =>
      validar.includes(`${c}) esperado="CARGAR CONSOLA ${c.toUpperCase()}" ;;`),
    ),
  );
  exigir(
    "modos-ver-y-aplicar-con-frase",
    JSON.stringify(opciones(limpio, "modo")) === '["ver","aplicar"]' &&
      /\n {12}ver\) ;;\n {12}aplicar\)\n {14}if \[ "\$CONFIRMACION" != "\$esperado" \]; then\n.*\n {16}exit 1\n/.test(
        validar,
      ) &&
      /\n {12}\*\) echo "::error::Modo no permitido \(ver o aplicar\)\."; exit 1 ;;\n/.test(
        validar,
      ),
  );
  exigir(
    "validar-sin-permisos-ni-secretos",
    /\n {4}permissions: \{\}\n/.test(validar) && !/secrets\.|vars\./.test(validar),
  );
  exigir("cargar-espera-a-validar", /\n {4}needs: validar\n/.test(cargar));
  exigir(
    "environment-del-cliente",
    /\n {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}\n/.test(cargar) &&
      (limpio.match(/environment:/g) ?? []).length === 1,
  );

  // Secretos: lista exacta, solo por `env:`, nunca dentro de un `run:`; sin Neon ni el token de la web.
  const usados = [...limpio.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1] ?? "");
  exigir(
    "secretos-lista-exacta",
    usados.length > 0 && usados.every((s) => SECRETOS_PERMITIDOS.includes(s)),
  );
  exigir("sin-neon", !/NEON_/.test(limpio));
  exigir("sin-expresiones-en-run", !/\$\{\{/.test(runs));
  exigir(
    "sin-secrets-inherit",
    !/secrets:\s*inherit/.test(limpio) && !/toJSON\((secrets|vars|inputs)\)/.test(limpio),
  );
  exigir(
    "sin-imprimir-entorno",
    !/\b(printenv|set -x|set -o xtrace)\b|(^|\s)env\s*($|\||>)|echo\s+["']?\$\{?(PEDERNAL|SECRET|TOKEN)/m.test(
      runs,
    ),
  );
  exigir(
    "sin-pasar-valores-desde-el-job-con-secretos",
    !/GITHUB_ENV|GITHUB_OUTPUT|GITHUB_STEP_SUMMARY|set-output|upload-artifact|\n {4}outputs:/.test(
      cargar,
    ) && !/GITHUB_ENV|upload-artifact/.test(limpio),
  );
  exigir(
    "permisos-minimos",
    /\npermissions:\n {2}contents: read\n/.test(limpio) &&
      !/:\s*write\b/.test(limpio) &&
      /\n {4}permissions:\n {6}contents: read\n/.test(cargar),
  );
  exigir(
    "comparte-el-grupo-de-migrar",
    /\nconcurrency:\n(?: {2}#.*\n)* {2}group: migrar-\$\{\{ inputs\.ambiente \}\}\n {2}cancel-in-progress: false\n/.test(
      texto,
    ),
  );
  const acciones = [...limpio.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1] ?? "");
  exigir(
    "acciones-fijadas-por-sha",
    acciones.length === 2 && acciones.every((a) => /@[0-9a-f]{40}$/.test(a)),
  );
  exigir("checkout-sin-credenciales", limpio.includes("persist-credentials: false"));
  exigir("sin-cache", !/cache:/.test(limpio));
  exigir("npm-ci-sin-scripts", limpio.includes("npm ci --omit=dev --ignore-scripts"));
  exigir("no-migra", !/migrar -- --aplicar|migrar -- aplicar/.test(limpio));

  // Orden y forma del paso que carga.
  const iAlDia = pasos.findIndex((p) => p.nombre.includes("La base tiene que estar al día"));
  const iCarga = pasos.findIndex((p) => p.nombre.includes("Cargar la consola del cliente"));
  exigir(
    "base-al-dia-antes-de-cargar",
    iAlDia >= 0 &&
      iAlDia < iCarga &&
      /npm run migrar -- --ver/.test(pasos[iAlDia]?.texto ?? "") &&
      /if ! grep -q "la base está al día"/.test(pasos[iAlDia]?.texto ?? ""),
  );
  exigir(
    "un-solo-paso-que-carga",
    (limpio.match(/npm run consola:cargar-entorno-de-cliente/g) ?? []).length === 1 &&
      !/npm run consola:cargar-entorno\b(?!-de-cliente)/.test(limpio),
  );
  const carga = pasos[iCarga]?.texto ?? "";
  exigir(
    "candado-de-host-en-el-paso-que-carga",
    carga.includes("PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}"),
  );
  exigir(
    "ambiente-y-modo-salen-de-validar",
    carga.includes("AMBIENTE: ${{ needs.validar.outputs.ambiente }}") &&
      carga.includes("MODO: ${{ needs.validar.outputs.modo }}") &&
      !/inputs\.(ambiente|modo)/.test(cargar),
  );
  exigir("rotar-por-env", /\n {10}ROTAR: \$\{\{ inputs\.rotar \}\}\n/.test(carga));
  exigir(
    "la-carga-no-se-ignora",
    !/continue-on-error|\|\| true|\bset \+e\b/.test(limpio) && !/\n\s+if:/.test(carga),
  );
  return problemas;
}

/** La DDL y los roles del código (script y adaptador). */
function problemasDelCodigo(script: string, adaptador: string): string[] {
  const s = sinComentariosTs(script);
  const a = sinComentariosTs(adaptador);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  // Los únicos roles con login: el de lectura y el de autenticación; el que escribe, exigido SIN login dentro de la transacción.
  exigir(
    "roles-de-la-consola-de-cliente-exactos",
    /export const ROLES_DE_LA_CONSOLA_DE_CLIENTE: readonly string\[\] = \[\n\s+ROL_DE_PLATAFORMA_DE_LECTURA,\n\s+ROL_DE_AUTENTICACION_DE_CONSOLA,\n\];/.test(
      a,
    ) && /export const ROL_DE_PLATAFORMA_DE_LECTURA = "pedernal_plataforma_lectura";/.test(a),
  );
  exigir(
    "aplica-con-la-lista-y-el-rol-que-escribe-sin-login",
    s.includes(
      "{ rolesPermitidos: ROLES_DE_LA_CONSOLA_DE_CLIENTE, sinLogin: [ROL_DE_PLATAFORMA] }",
    ),
  );
  const logins = /const logins: Array<\{ rol: string; variable: string \}> = \[([\s\S]*?)\];/.exec(
    s,
  )?.[1];
  exigir(
    "da-login-solo-a-lectura-y-autenticacion",
    logins !== undefined &&
      (logins.match(/rol:/g) ?? []).length === 2 &&
      /rol: ROL_DE_AUTENTICACION_DE_CONSOLA, variable: PEDERNAL_DB_AUTENTICACION/.test(logins) &&
      /rol: ROL_DE_PLATAFORMA_DE_LECTURA, variable: PEDERNAL_DB_PLATAFORMA/.test(logins),
  );
  exigir(
    "comprueba-el-rol-que-escribe-antes-y-despues",
    (s.match(/roles\[ROL_DE_PLATAFORMA\]\?\.puedeEntrar !== false/g) ?? []).length === 2,
  );
  // La DDL de todo el camino: dos ALTER ROLE exactos, armados en el servidor, y nada más.
  exigir(
    "script-sin-sql",
    !/\b(ALTER|CREATE|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|TRUNCATE)\s+[A-Z]/.test(s) &&
      !/\.query\(/.test(s),
  );
  const alters = [...a.matchAll(/ALTER ROLE[^']*/g)].map((m) => m[0]);
  exigir(
    "ddl-exacta",
    JSON.stringify(alters) ===
      JSON.stringify([
        "ALTER ROLE %I WITH LOGIN PASSWORD %L VALID UNTIL %L",
        "ALTER ROLE %I VALID UNTIL %L",
      ]) &&
      !/\b(CREATE|DROP)\s+(ROLE|USER|TABLE|FUNCTION|POLICY|SCHEMA)|\b(GRANT|REVOKE)\b|SET\s+(SESSION\s+AUTHORIZATION|ROLE)|\b(SUPERUSER|BYPASSRLS|CREATEROLE|CREATEDB|REPLICATION)\b/i.test(
        a,
      ),
  );
  exigir(
    "ddl-armada-en-el-servidor",
    /format\('ALTER ROLE %I WITH LOGIN PASSWORD %L VALID UNTIL %L', \$1::text, \$2::text/.test(a) &&
      /format\('ALTER ROLE %I VALID UNTIL %L', \$1::text/.test(a) &&
      ![...a.matchAll(/`[^`]*`/g)].some((m) => /ALTER ROLE/.test(m[0])),
  );
  exigir(
    "rechaza-un-rol-fuera-de-la-lista-antes-de-abrir",
    /for \(const rol of \[\.\.\.cambio\.loginsNuevos\.map\(\(l\) => l\.rol\), \.\.\.cambio\.renovar\]\) \{\n\s+if \(!\(opciones\.rolesPermitidos \?\? ROLES_DE_LA_CONSOLA\)\.includes\(rol\)\) \{\n\s+throw/.test(
      a,
    ) && a.indexOf("rolesPermitidos ?? ROLES_DE_LA_CONSOLA") < a.indexOf('query("BEGIN")'),
  );
  exigir(
    "sin-login-dentro-de-la-transaccion-antes-de-vercel",
    (() => {
      const comprobacion = a.indexOf("AND rolcanlogin");
      return (
        comprobacion > a.indexOf('query("BEGIN")') &&
        comprobacion < a.indexOf("await entreTanto()") &&
        /if \(rows\.length > 0\) \{\n\s+throw new ErrorDeConfiguracion/.test(a)
      );
    })(),
  );
  return problemas;
}

const violaciones: Array<[string, (t: string) => string]> = [
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  ["desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != ""')],
  [
    "ambiente-es-la-lista-cerrada-de-consolas",
    (t) =>
      t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - produccion\n"),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-consolas",
    (t) => t.replace('*) echo "::error::Ambiente no permitido."; exit 1 ;;', "*) ;;"),
  ],
  ["frase-por-cliente", (t) => t.replaceAll("CARGAR CONSOLA CLIENTE-HDN", "ok")],
  [
    "modos-ver-y-aplicar-con-frase",
    (t) => t.replace("          - aplicar\n", "          - aplicar\n          - forzar\n"),
  ],
  [
    "modos-ver-y-aplicar-con-frase",
    (t) => t.replace('if [ "$CONFIRMACION" != "$esperado" ]; then', "if false; then"),
  ],
  [
    "validar-sin-permisos-ni-secretos",
    (t) =>
      t.replace(
        "          CONFIRMACION: ${{ inputs.confirmacion }}\n",
        "          CONFIRMACION: ${{ inputs.confirmacion }}\n          X: ${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}\n",
      ),
  ],
  ["cargar-espera-a-validar", (t) => t.replace("    needs: validar\n", "")],
  [
    "environment-del-cliente",
    (t) =>
      t.replace("environment: ${{ needs.validar.outputs.ambiente }}", "environment: produccion"),
  ],
  [
    "secretos-lista-exacta",
    (t) =>
      t.replaceAll("secrets.PEDERNAL_VERCEL_TOKEN_CONSOLA }}", "secrets.PEDERNAL_VERCEL_TOKEN }}"),
  ],
  [
    "sin-neon",
    (t) =>
      t.replace(
        "          ROTAR: ${{ inputs.rotar }}\n",
        "          ROTAR: ${{ inputs.rotar }}\n          NEON_API_KEY: x\n",
      ),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        "run: npm run consola:cargar-entorno-de-cliente",
        "run: npm run consola:cargar-entorno-de-cliente ${{ inputs.ambiente }}",
      ),
  ],
  [
    "sin-secrets-inherit",
    (t) =>
      t.replace(
        "    environment: ${{ needs.validar.outputs.ambiente }}\n",
        "    environment: ${{ needs.validar.outputs.ambiente }}\n    secrets: inherit\n",
      ),
  ],
  [
    "sin-imprimir-entorno",
    (t) =>
      t.replace(
        "run: npm run consola:cargar-entorno-de-cliente",
        "run: printenv && npm run consola:cargar-entorno-de-cliente",
      ),
  ],
  [
    "sin-pasar-valores-desde-el-job-con-secretos",
    (t) =>
      t.replace(
        "run: npm run consola:cargar-entorno-de-cliente",
        'run: echo "x=1" >> "$GITHUB_OUTPUT" && npm run consola:cargar-entorno-de-cliente',
      ),
  ],
  [
    "permisos-minimos",
    (t) => t.replace("permissions:\n  contents: read\n", "permissions:\n  contents: write\n"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: consola"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("cancel-in-progress: false", "cancel-in-progress: true"),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v4"),
  ],
  [
    "checkout-sin-credenciales",
    (t) => t.replace("persist-credentials: false", "persist-credentials: true"),
  ],
  ["sin-cache", (t) => t.replace("node-version: 24\n", "node-version: 24\n          cache: npm\n")],
  ["npm-ci-sin-scripts", (t) => t.replace("npm ci --omit=dev --ignore-scripts", "npm ci")],
  ["no-migra", (t) => t.replace("npm run migrar -- --ver |", "npm run migrar -- --aplicar |")],
  [
    "base-al-dia-antes-de-cargar",
    (t) => t.replace('if ! grep -q "la base está al día"', 'if grep -q "faltan aplicar"'),
  ],
  [
    "un-solo-paso-que-carga",
    (t) =>
      t.replace(
        "      - name: Cargar la consola del cliente",
        "      - run: npm run consola:cargar-entorno-de-cliente\n      - name: Cargar la consola del cliente",
      ),
  ],
  [
    "candado-de-host-en-el-paso-que-carga",
    (t) =>
      t.replace(
        "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n          PEDERNAL_VERCEL_TOKEN_CONSOLA: ${{ secrets.PEDERNAL_VERCEL_TOKEN_CONSOLA }}\n",
        "          PEDERNAL_VERCEL_TOKEN_CONSOLA: ${{ secrets.PEDERNAL_VERCEL_TOKEN_CONSOLA }}\n",
      ),
  ],
  [
    "ambiente-y-modo-salen-de-validar",
    (t) =>
      t.replace(
        "          MODO: ${{ needs.validar.outputs.modo }}",
        "          MODO: ${{ inputs.modo }}",
      ),
  ],
  [
    "rotar-por-env",
    (t) => t.replace("ROTAR: ${{ inputs.rotar }}", "ROTAR: ${{ github.event.inputs.rotar }}"),
  ],
  [
    "la-carga-no-se-ignora",
    (t) =>
      t.replace(
        "run: npm run consola:cargar-entorno-de-cliente",
        "run: npm run consola:cargar-entorno-de-cliente || true",
      ),
  ],
];

const deScript: Array<[string, (t: string) => string]> = [
  [
    "aplica-con-la-lista-y-el-rol-que-escribe-sin-login",
    (t) =>
      t.replace(
        "{ rolesPermitidos: ROLES_DE_LA_CONSOLA_DE_CLIENTE, sinLogin: [ROL_DE_PLATAFORMA] }",
        "{ rolesPermitidos: ROLES_DE_LA_CONSOLA_DE_CLIENTE }",
      ),
  ],
  [
    "da-login-solo-a-lectura-y-autenticacion",
    (t) =>
      t.replace(
        "{ rol: ROL_DE_PLATAFORMA_DE_LECTURA, variable: PEDERNAL_DB_PLATAFORMA }",
        "{ rol: ROL_DE_PLATAFORMA, variable: PEDERNAL_DB_PLATAFORMA }",
      ),
  ],
  [
    "comprueba-el-rol-que-escribe-antes-y-despues",
    (t) =>
      t.replace("if (despues.roles[ROL_DE_PLATAFORMA]?.puedeEntrar !== false) {", "if (false) {"),
  ],
  [
    "script-sin-sql",
    (t) =>
      t.replace(
        "const despues = await leerEstado(cadena);",
        'const despues = await leerEstado(cadena); void "GRANT SELECT";',
      ),
  ],
];

const deAdaptador: Array<[string, (t: string) => string]> = [
  [
    "roles-de-la-consola-de-cliente-exactos",
    (t) =>
      t.replace(
        "  ROL_DE_PLATAFORMA_DE_LECTURA,\n  ROL_DE_AUTENTICACION_DE_CONSOLA,\n];",
        "  ROL_DE_PLATAFORMA_DE_LECTURA,\n  ROL_DE_AUTENTICACION_DE_CONSOLA,\n  ROL_DE_PLATAFORMA,\n];",
      ),
  ],
  [
    "ddl-exacta",
    (t) => t.replace("'ALTER ROLE %I VALID UNTIL %L'", "'ALTER ROLE %I SUPERUSER VALID UNTIL %L'"),
  ],
  [
    "ddl-exacta",
    (t) =>
      t.replace(
        'await cliente.query(sentenciaDe(rows[0]?.["sentencia"]));\n      }\n      const sinLogin',
        'await cliente.query(sentenciaDe(rows[0]?.["sentencia"]));\n        await cliente.query("GRANT pedernal_plataforma TO x");\n      }\n      const sinLogin',
      ),
  ],
  [
    "ddl-armada-en-el-servidor",
    (t) =>
      t.replace(
        "format('ALTER ROLE %I VALID UNTIL %L', $1::text",
        "format('ALTER ROLE ' || $1 || ' VALID UNTIL %L', $1::text",
      ),
  ],
  [
    "rechaza-un-rol-fuera-de-la-lista-antes-de-abrir",
    (t) =>
      t.replace(
        "if (!(opciones.rolesPermitidos ?? ROLES_DE_LA_CONSOLA).includes(rol)) {",
        "if (false) {",
      ),
  ],
  [
    "sin-login-dentro-de-la-transaccion-antes-de-vercel",
    (t) => t.replace("AND rolcanlogin", "AND true"),
  ],
];

describe("workflow cargar-entorno-consola-de-cliente.yml", () => {
  it("el archivo real cumple todas las propiedades", () => {
    expect(problemasDelWorkflow(WORKFLOW)).toEqual([]);
  });

  it.each(violaciones)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(WORKFLOW);
    expect(roto).not.toBe(WORKFLOW);
    expect(problemasDelWorkflow(roto)).toContain(codigo);
  });
});

describe("código de la carga de la consola de un cliente: roles y DDL exacta", () => {
  it("el código real cumple todas las propiedades", () => {
    expect(problemasDelCodigo(SCRIPT, ADAPTADOR)).toEqual([]);
  });

  it("la lista de roles con login, evaluada: lectura y autenticación, nunca el que escribe", () => {
    expect([...ROLES_DE_LA_CONSOLA_DE_CLIENTE]).toEqual([
      "pedernal_plataforma_lectura",
      "pedernal_autenticacion_plataforma",
    ]);
    expect(ROLES_DE_LA_CONSOLA_DE_CLIENTE).not.toContain("pedernal_plataforma");
  });

  it.each(deScript)("violación inyectada en el script: %s", (codigo, romper) => {
    const roto = romper(SCRIPT);
    expect(roto).not.toBe(SCRIPT);
    expect(problemasDelCodigo(roto, ADAPTADOR)).toContain(codigo);
  });

  it.each(deAdaptador)("violación inyectada en el adaptador: %s", (codigo, romper) => {
    const roto = romper(ADAPTADOR);
    expect(roto).not.toBe(ADAPTADOR);
    expect(problemasDelCodigo(SCRIPT, roto)).toContain(codigo);
  });

  it("toda propiedad evaluada tiene su violación inyectada", () => {
    problemasDelWorkflow(WORKFLOW);
    problemasDelCodigo(SCRIPT, ADAPTADOR);
    const cubiertos = new Set(
      [...violaciones, ...deScript, ...deAdaptador].map(([codigo]) => codigo),
    );
    for (const codigo of CODIGOS) expect(cubiertos.has(codigo), codigo).toBe(true);
  });
});
