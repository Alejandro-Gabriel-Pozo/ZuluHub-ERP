import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `respaldar-cliente.yml` (séptimo flujo de un cliente con base propia; excepción de `CLAUDE.md`): copia de seguridad de SOLO LECTURA de
 * la base de `cliente-hdn` y, desde el 14/12/2026 (dueño, «Si lo apruebo y mergear...»), de la de `produccion`. Candados de `PR-ARCH-copias-de-seguridad-DISENO.md` §2.3, una violación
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

/** Lo que puede tener el manifiesto que queda sin cifrar en R2: fechas, tamaños, cantidades y huellas. */
const CLAVES_DEL_REDUCIDO = [
  "cantidad_migraciones",
  "huella_de_contenido",
  "hora_art",
  "sha256_del_archivo_cifrado",
  "tablas",
  "tamano_del_archivo_cifrado",
  "ultima_migracion",
].sort();

/** Un manifiesto completo de ejemplo, con lo que NO puede salir. */
const COMPLETO = {
  version_postgres: "18.1",
  rol: "rol_dueno_de_prueba",
  ultima_migracion: { nombre: "0211_x.sql", checksum: "abc", autor: "persona de prueba" },
  cantidad_migraciones: 180,
  extensiones: { plpgsql: "1.0" },
  tablas: { "public.persona": { filas: 3, huella: "99", ejemplo: "persona de prueba" } },
  hora_art: "2026-12-25T10:00:00-03:00",
  corrida: "https://ejemplo/corrida",
  huella_de_contenido: "h",
  aprobado_por: "usuario-de-prueba",
};

/** El filtro de `jq` del workflow, ejecutado sobre el ejemplo. */
function reducir(filtro: string): Record<string, unknown> {
  const r = spawnSync("bash", ["-c", 'jq --arg sha s --argjson tamano 10 "$1"', "x", filtro], {
    encoding: "utf8",
    input: JSON.stringify(COMPLETO),
  });
  return r.status === 0 ? (JSON.parse(r.stdout) as Record<string, unknown>) : {};
}

const clavesDelReducido = (filtro: string): string =>
  JSON.stringify(Object.keys(reducir(filtro)).sort());

/** Los ambientes que se respaldan, cada uno con su frase EXACTA y su prefijo en R2 (lista cerrada; uno nuevo es decisión del dueño). */
const AMBIENTES_PERMITIDOS: Readonly<Record<string, { frase: string; codigo: string }>> = {
  "cliente-hdn": { frase: "RESPALDAR CLIENTE-HDN", codigo: "hdn" },
  produccion: { frase: "RESPALDAR PRODUCCION", codigo: "produccion" },
};

/**
 * Lo único que puede tocar la conexión al ORIGEN (`$PEDERNAL_DB_MIGRACIONES`): lista de PERMITIDOS, línea por línea. Cualquier otra línea
 * que la nombre (otro psql, un `-c`, `pg_restore`, `COPY … FROM` por psql) falla. Las de psql abren con `default_transaction_read_only=on`.
 */
const LINEAS_PERMITIDAS_CONTRA_EL_ORIGEN: readonly RegExp[] = [
  /^\s*\[ -n "\$\{PEDERNAL_DB_MIGRACIONES:-\}" \] \|\| faltan="\$faltan PEDERNAL_DB_DUENO_DIRECTA"$/,
  /^\s*PEDERNAL_DB_MIGRACIONES: \$\{\{ secrets\.PEDERNAL_DB_DUENO_DIRECTA \}\}$/,
  /^\s*evade=\$\(PGOPTIONS='-c default_transaction_read_only=on' psql "\$PEDERNAL_DB_MIGRACIONES" -tAc "SELECT [^"]*"\)$/,
  /^\s*fuera=\$\(PGOPTIONS='-c row_security=off -c default_transaction_read_only=on' psql "\$PEDERNAL_DB_MIGRACIONES" -tAc "SHOW [a-z_]+"\)$/,
  /^\s*psql -q "\$PEDERNAL_DB_MIGRACIONES" -v ON_ERROR_STOP=1 -f manifiesto\.sql$/,
  /^\s*pg_dump --dbname="\$PEDERNAL_DB_MIGRACIONES" --snapshot="\$snap" \\$/,
  /^\s*pg_dumpall --dbname="\$PEDERNAL_DB_MIGRACIONES" --roles-only --no-role-passwords \\$/,
];

/** Las sentencias permitidas en `manifiesto.sql` (lo único de SQL que corre contra el origen): lectura y la transacción de la foto. */
const SENTENCIAS_PERMITIDAS: readonly RegExp[] = [
  /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY$/,
  /^SELECT\b/,
  /^COMMIT$/,
];
const META_COMANDOS_PERMITIDOS: readonly RegExp[] = [
  /^\\set ON_ERROR_STOP on$/,
  /^\\set VERBOSITY sqlstate$/,
  /^\\pset (format unaligned|tuples_only on)$/,
  /^\\o( [a-z_]+\.(txt|json))?$/,
  /^\\! bash volcar\.sh$/,
];
/** Las funciones que puede llamar `manifiesto.sql` (incluida la consulta armada para `query_to_xml`): todas de solo lectura. */
const FUNCIONES_PERMITIDAS = new Set([
  "pg_export_snapshot",
  "json_build_object",
  "jsonb_build_object",
  "json_object_agg",
  "jsonb_object_agg",
  "current_setting",
  "count",
  "sum",
  "coalesce",
  "hashtextextended",
  "xpath",
  "query_to_xml",
  "format",
  // El `text()` de las rutas XPath (`/row/filas/text()`): no es una función de SQL.
  "text",
]);

/** El texto de `manifiesto.sql` tal como lo escribe el heredoc (sin la sangría del YAML). */
function manifiestoDelOrigen(limpio: string): string | null {
  const m = /cat > manifiesto\.sql <<'SQL'\n([\s\S]*?)\n {10}SQL\n/.exec(limpio);
  return m === null ? null : (m[1] as string).replace(/^ {10}/gm, "");
}

/** Sentencias de SQL (cortadas por `;` al final de línea) y meta-comandos de psql (líneas que empiezan con `\`). */
function partesDelManifiesto(sql: string): { meta: string[]; sentencias: string[] } {
  const meta: string[] = [];
  const sentencias: string[] = [];
  let actual: string[] = [];
  for (const linea of sql.split("\n")) {
    const l = linea.trim();
    if (l === "" && actual.length === 0) continue;
    if (l.startsWith("\\") && actual.length === 0) {
      meta.push(l);
      continue;
    }
    // `SELECT … \gset` termina la sentencia con un meta-comando en vez de `;`.
    const conGset = /^(.*?)\s*\\gset$/.exec(l);
    actual.push(conGset === null ? l : (conGset[1] as string));
    if (conGset !== null || l.endsWith(";")) {
      sentencias.push(actual.join(" ").replace(/;$/, "").replace(/\s+/g, " ").trim());
      actual = [];
    }
  }
  if (actual.length > 0) sentencias.push(actual.join(" ").trim());
  return { meta, sentencias };
}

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
  const opciones = [...limpio.matchAll(/^ {10}- (\S+)$/gm)].map((m) => m[1] as string);
  exigir(
    "ambiente-es-la-lista-cerrada-de-un-cliente",
    JSON.stringify(opciones) === JSON.stringify(Object.keys(AMBIENTES_PERMITIDOS)),
  );
  // Cada ambiente con SU frase exacta y SU prefijo, y ningún otro caso en la validación (el `*)` corta).
  const casos = [
    ...limpio.matchAll(/^ {12}([a-z][a-z0-9-]*)\) esperado="([^"]*)"; codigo="([a-z0-9-]*)" ;;$/gm),
  ].map((m) => [m[1] as string, { frase: m[2] as string, codigo: m[3] as string }] as const);
  exigir(
    "frase-exacta-por-ambiente",
    JSON.stringify(Object.fromEntries(casos)) === JSON.stringify(AMBIENTES_PERMITIDOS) &&
      /^ {12}\*\) echo "::error::Ambiente no permitido\."; exit 1 ;;$/m.test(limpio) &&
      /if \[ "\$CONFIRMACION" != "\$esperado" \]; then/.test(limpio),
  );
  // Cada ambiente guarda, lista y limpia SOLO bajo su prefijo: comparten bucket sin pisarse.
  exigir(
    "prefijo-propio-por-ambiente",
    /prefijo="respaldos\/\$CODIGO\/\$anio\/\$mes\/\$\{CODIGO\}_/.test(limpio) &&
      /--prefix "respaldos\/\$CODIGO\/"/.test(limpio) &&
      /registro\/\$CODIGO\/limpieza-/.test(limpio) &&
      ![...limpio.matchAll(/respaldos\/[^$\s"]/g)].length &&
      ![...limpio.matchAll(/registro\/limpieza/g)].length,
  );

  // §2.3-3: nunca la clave de la API de Neon.
  exigir("sin-neon-api-key", !/NEON_API_KEY|NEON_PROJECT_ID/.test(limpio));

  // §2.3-4: solo lectura contra el ORIGEN. Lista de PERMITIDOS: qué líneas tocan la conexión, qué sentencias y qué funciones corren.
  const lineasConElOrigen = limpio
    .split("\n")
    .filter((l) => l.includes("PEDERNAL_DB_MIGRACIONES") && !/127\.0\.0\.1/.test(l));
  exigir(
    "origen-solo-comandos-permitidos",
    lineasConElOrigen.length > 0 &&
      lineasConElOrigen.every((l) => LINEAS_PERMITIDAS_CONTRA_EL_ORIGEN.some((p) => p.test(l))),
  );
  exigir(
    "origen-psql-en-solo-lectura",
    /PGOPTIONS='[^']*-c default_transaction_read_only=on[^']*' \\\n\s+psql -q "\$PEDERNAL_DB_MIGRACIONES" -v ON_ERROR_STOP=1 -f manifiesto\.sql/.test(
      limpio,
    ),
  );
  const manifiesto = manifiestoDelOrigen(limpio);
  const partes = partesDelManifiesto(manifiesto ?? "");
  exigir(
    "manifiesto-solo-sentencias-permitidas",
    manifiesto !== null &&
      partes.sentencias.length > 0 &&
      partes.sentencias.every((x) => SENTENCIAS_PERMITIDAS.some((p) => p.test(x))) &&
      partes.meta.every((x) => META_COMANDOS_PERMITIDOS.some((p) => p.test(x))),
  );
  // Las consultas armadas adentro de `query_to_xml` (texto de `format`) también son solo SELECT.
  const consultasArmadas = [...(manifiesto ?? "").matchAll(/format\('([^']*)'/g)].map(
    (m) => m[1] as string,
  );
  const funciones = [...(manifiesto ?? "").matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)]
    .map((m) => (m[1] as string).toLowerCase())
    .filter((f) => !["select", "from", "in", "as", "and", "or", "not"].includes(f));
  exigir(
    "manifiesto-solo-funciones-permitidas",
    funciones.length > 0 &&
      funciones.every((f) => FUNCIONES_PERMITIDAS.has(f)) &&
      consultasArmadas.every((q) => /^SELECT\b/.test(q)),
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
  // Y ese grupo COINCIDE con el de `migrar.yml` para cada ambiente (incluido `produccion`): mismo texto de grupo y el ambiente en su lista.
  const migrar = sinComentarios(todos["migrar.yml"] ?? "");
  const opcionesDeMigrar = new Set([...migrar.matchAll(/^ {10}- (\S+)$/gm)].map((m) => m[1]));
  exigir(
    "mismo-grupo-que-migrar-en-cada-ambiente",
    /^ {2}group: migrar-\$\{\{ inputs\.ambiente \}\}$/m.test(migrar) &&
      opciones.length > 0 &&
      opciones.every((o) => opcionesDeMigrar.has(o)),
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
    // El `exit 1` tiene que estar dentro del mismo `if` (no el de cualquier paso posterior).
    /echo "::error::La restauración de control NO coincide(?:(?!\n +fi\n)[\s\S])*?\n +exit 1\n/.test(
      limpio,
    ),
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

  // El repositorio es público: nada sube sin cifrar, ni el registro muestra filas, huellas o el texto de un error.
  const subidas = [...limpio.matchAll(/^ {10}path: (.*)$/gm)].map((m) => m[1] as string);
  exigir(
    "solo-se-suben-archivos-cifrados",
    subidas.length > 0 &&
      subidas.every((r) => r.endsWith(".tar.gpg")) &&
      !/^ {10}path: \|/m.test(limpio),
  );
  exigir("sin-diff-de-filas-en-el-registro", !/\bdiff </.test(limpio));
  const pasosConBase = [
    "Guardia de rol",
    "Exportar la foto",
    "Restaurar en un postgres",
    "Armar el manifiesto final",
  ];
  exigir(
    "errores-de-la-base-fuera-del-registro",
    pasosConBase.every((n) => {
      const paso = limpio.split(/\n(?= {6}- )/).find((x) => x.includes(n)) ?? "";
      return /callar_errores "[a-z ]+"\n/.test(paso);
    }) && !/trap limpiar EXIT/.test(limpio),
  );
  const conLaFrase = limpio
    .split(/\n(?= {6}- )/)
    .filter((x) => x.includes("secrets.PEDERNAL_RESPALDO_FRASE"));
  exigir(
    "la-frase-nunca-al-registro",
    conLaFrase.length > 0 &&
      conLaFrase.every(
        (x) =>
          !/\bset -[a-z]*x|\bprintenv\b|^\s*env\s*($|\|)|echo[^\n]*\$\{?PEDERNAL_RESPALDO_FRASE/m.test(
            x,
          ),
      ),
  );

  // Lo único que va SIN CIFRAR a R2 es el manifiesto reducido.
  exigir(
    "a-r2-solo-el-manifiesto-reducido",
    /aws s3 cp manifiesto-para-r2\.json "s3:\/\/\$PEDERNAL_R2_BUCKET\/\$PREFIJO\.manifiesto\.json"/.test(
      limpio,
    ) && !/aws s3 cp manifiesto\.json /.test(limpio),
  );
  const filtroDelReducido =
    /\n {12}'(\{hora_art[^']*)' \\\n {12}manifiesto\.json > manifiesto-para-r2\.json\n/.exec(
      limpio,
    )?.[1];
  exigir(
    "manifiesto-reducido-sin-nombres-ni-direcciones",
    filtroDelReducido !== undefined &&
      clavesDelReducido(filtroDelReducido) === JSON.stringify(CLAVES_DEL_REDUCIDO),
  );

  // El registro de limpieza también va sin cifrar a R2.
  const filtroDelRegistro = /\n {12}'(\{hora_art: \$hora[^']*)' \\\n/.exec(limpio)?.[1];
  exigir(
    "registro-de-limpieza-sin-nombres-ni-enlaces",
    filtroDelRegistro !== undefined &&
      JSON.stringify(Object.keys(armarRegistro(filtroDelRegistro)).sort()) ===
        JSON.stringify(["borrados", "hora_art", "numero_de_corrida"]) &&
      !/aprobado_por|GITHUB_TRIGGERING_ACTOR|GITHUB_SERVER_URL/.test(
        limpio.split(/\n(?= {6}- )/).find((x) => x.includes('name: "Limpieza')) ?? "aprobado_por",
      ),
  );

  return problemas;
}

/** El `jq` que arma el registro de limpieza, ejecutado con valores de ejemplo. */
function armarRegistro(filtro: string): Record<string, unknown> {
  const argumentos =
    '--arg hora h --argjson numero 7 --argjson borrados "[]" --arg corrida https://ejemplo --arg aprobado_por persona-de-prueba';
  const r = spawnSync("bash", ["-c", `jq -n ${argumentos} "$1"`, "x", filtro], {
    encoding: "utf8",
  });
  return r.status === 0 ? (JSON.parse(r.stdout) as Record<string, unknown>) : {};
}

function leerTodos(): Record<string, string> {
  const archivos: Record<string, string> = {};
  for (const nombre of readdirSync(CARPETA).filter((n) => /\.ya?ml$/.test(n))) {
    archivos[nombre] = readFileSync(join(CARPETA, nombre), "utf8");
  }
  return archivos;
}

const VIOLACIONES: Array<[string, (t: string) => string]> = [
  ...["aprobado_por: $aprobado_por", "corrida: $corrida"].map(
    (campo): [string, (t: string) => string] => [
      "registro-de-limpieza-sin-nombres-ni-enlaces",
      (t) => t.replace("numero_de_corrida: $numero, ", `numero_de_corrida: $numero, ${campo}, `),
    ],
  ),
  [
    "a-r2-solo-el-manifiesto-reducido",
    (t) => t.replace("aws s3 cp manifiesto-para-r2.json ", "aws s3 cp manifiesto.json "),
  ],
  ...["aprobado_por", "rol", "corrida"].map((campo): [string, (t: string) => string] => [
    "manifiesto-reducido-sin-nombres-ni-direcciones",
    (t) => t.replace("'{hora_art, ", `'{hora_art, ${campo}, `),
  ]),
  [
    "solo-se-suben-archivos-cifrados",
    (t) =>
      t.replace("path: ${{ runner.temp }}/errores.tar.gpg", "path: ${{ runner.temp }}/errores"),
  ],
  [
    "sin-diff-de-filas-en-el-registro",
    (t) =>
      t.replace(
        "jq -n -r --slurpfile a canonical.json",
        "diff <(jq . canonical.json) <(true)\n            jq -n -r --slurpfile a canonical.json",
      ),
  ],
  [
    "errores-de-la-base-fuera-del-registro",
    (t) => t.replace('callar_errores "volcado"\n', "true\n"),
  ],
  [
    "la-frase-nunca-al-registro",
    (t) =>
      t.replace(
        'callar_errores "cifrado"\n',
        'callar_errores "cifrado"\n          echo "$PEDERNAL_RESPALDO_FRASE"\n',
      ),
  ],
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
  ["ambiente-es-la-lista-cerrada-de-un-cliente", (t) => t.replace("          - produccion\n", "")],
  [
    "frase-exacta-por-ambiente",
    (t) => t.replace('esperado="RESPALDAR PRODUCCION"', 'esperado="RESPALDAR"'),
  ],
  [
    "frase-exacta-por-ambiente",
    (t) => t.replace('esperado="RESPALDAR CLIENTE-HDN"', 'esperado="RESPALDAR PRODUCCION"'),
  ],
  [
    "frase-exacta-por-ambiente",
    (t) =>
      t.replace(
        '            *) echo "::error::Ambiente no permitido."; exit 1 ;;',
        '            preview) esperado="RESPALDAR PREVIEW"; codigo="preview" ;;\n            *) echo "::error::Ambiente no permitido."; exit 1 ;;',
      ),
  ],
  ["frase-exacta-por-ambiente", (t) => t.replace('codigo="produccion" ;;', 'codigo="hdn" ;;')],
  [
    "prefijo-propio-por-ambiente",
    (t) => t.replace('--prefix "respaldos/$CODIGO/"', '--prefix "respaldos/"'),
  ],
  [
    "prefijo-propio-por-ambiente",
    (t) =>
      t.replace(
        'prefijo="respaldos/$CODIGO/$anio/$mes/${CODIGO}_',
        'prefijo="respaldos/hdn/$anio/$mes/${CODIGO}_',
      ),
  ],
  [
    "prefijo-propio-por-ambiente",
    (t) =>
      t.replace(
        'registro/$CODIGO/limpieza-$registro_hora-ART.json" \\',
        'registro/limpieza-$registro_hora-ART.json" \\',
      ),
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
    "origen-solo-comandos-permitidos",
    (t) =>
      t.replace(
        "evade=$(PGOPTIONS='-c default_transaction_read_only=on' psql",
        'psql "$PEDERNAL_DB_MIGRACIONES" -c "SELECT 1"\n          evade=$(PGOPTIONS=\'-c default_transaction_read_only=on\' psql',
      ),
  ],
  [
    "origen-solo-comandos-permitidos",
    (t) =>
      t.replace(
        '-tAc "SHOW row_security")',
        '-tAc "SHOW row_security")\n          pg_restore --dbname="$PEDERNAL_DB_MIGRACIONES" base.dump',
      ),
  ],
  [
    "origen-solo-comandos-permitidos",
    (t) =>
      t.replace(
        'evade=$(PGOPTIONS=\'-c default_transaction_read_only=on\' psql "$PEDERNAL_DB_MIGRACIONES" -tAc "SELECT',
        'evade=$(psql "$PEDERNAL_DB_MIGRACIONES" -tAc "SELECT',
      ),
  ],
  [
    "origen-psql-en-solo-lectura",
    (t) => t.replace(" -c default_transaction_read_only=on -c TimeZone=UTC", " -c TimeZone=UTC"),
  ],
  [
    "manifiesto-solo-funciones-permitidas",
    (t) => t.replace("SELECT :'snap';", "SELECT :'snap', nextval('cualquiera');"),
  ],
  [
    "manifiesto-solo-funciones-permitidas",
    (t) => t.replace("SELECT :'snap';", "SELECT :'snap', lo_import('/etc/passwd');"),
  ],
  [
    "manifiesto-solo-funciones-permitidas",
    (t) =>
      t.replace(
        "format('SELECT count(*) AS filas,",
        "format('DELETE FROM %I.%I RETURNING 1; SELECT count(*) AS filas,",
      ),
  ],
  [
    "manifiesto-solo-sentencias-permitidas",
    (t) =>
      t.replace(
        "          \\! bash volcar.sh",
        "          \\! rm -rf /\n          \\! bash volcar.sh",
      ),
  ],
  [
    "manifiesto-solo-sentencias-permitidas",
    (t) =>
      t.replace(
        "          \\! bash volcar.sh",
        "          DO $do$ BEGIN PERFORM 1; END $do$;\n          \\! bash volcar.sh",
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
        "evade=$(PGOPTIONS=",
        'echo "${{ secrets.PEDERNAL_RESPALDO_FRASE }}"; evade=$(PGOPTIONS=',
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
      t.replace(/(la foto original\. No se cifra ni se sube nada\."[\s\S]*?\n) {12}exit 1\n/, "$1"),
  ],
  [
    "cifrado-y-subida-solo-si-no-es-duplicado",
    (t) =>
      t.replace(
        /(name: Armar el manifiesto final[^\n]*\n) +if: steps\.identidad\.outputs\.ya_existe != 'true'\n/,
        "$1",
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

/** Una escritura por cada clase pedida (dueño, 14/12/2026): cada una, metida en `manifiesto.sql`, tiene que fallar por la lista de permitidos. */
const ESCRITURAS: readonly string[] = [
  "INSERT INTO migracion VALUES ('x', 'y');",
  "UPDATE migracion SET checksum = 'x';",
  "DELETE FROM migracion;",
  "CREATE TEMP TABLE t (x int);",
  "CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'SELECT 1';",
  "ALTER TABLE migracion ADD COLUMN x int;",
  "DROP TABLE migracion;",
  "TRUNCATE migracion;",
  "GRANT SELECT ON migracion TO PUBLIC;",
  "COPY migracion FROM '/tmp/x';",
  "\\copy migracion FROM 'x.csv'",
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

  it.each(ESCRITURAS)(
    "manifiesto-solo-sentencias-permitidas: una escritura contra el origen falla (%s)",
    (escritura) => {
      const roto = ARCHIVO.replace(
        "          \\! bash volcar.sh",
        `          ${escritura}\n          \\! bash volcar.sh`,
      );
      expect(roto).not.toBe(ARCHIVO);
      expect(problemasDe(roto, leerTodos())).toContain("manifiesto-solo-sentencias-permitidas");
    },
  );

  it("mismo-grupo-que-migrar-en-cada-ambiente: si migrar.yml cambia su grupo o deja de listar produccion, falla", () => {
    const todos = leerTodos();
    const migrar = todos["migrar.yml"] ?? "";
    for (const roto of [
      migrar.replace(
        "group: migrar-${{ inputs.ambiente }}",
        "group: migrar-x-${{ inputs.ambiente }}",
      ),
      migrar.replace("          - produccion\n", ""),
    ]) {
      expect(roto).not.toBe(migrar);
      expect(problemasDe(ARCHIVO, { ...todos, "migrar.yml": roto })).toContain(
        "mismo-grupo-que-migrar-en-cada-ambiente",
      );
    }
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
      if (codigo === "mismo-grupo-que-migrar-en-cada-ambiente") continue;
      expect(cubiertos.has(codigo), codigo).toBe(true);
    }
  });
});

/** El filtro de errores TAL COMO ESTÁ en el workflow, ejecutado con salidas de ejemplo de Postgres que traen datos. */
describe("lo que el respaldo dice de un error en el registro público", () => {
  const filtro = (
    /cat > "\$RUNNER_TEMP\/sin-datos\.sh" <<'SIN_DATOS'\n([\s\S]*?)\n {10}SIN_DATOS\n/.exec(
      ARCHIVO,
    )?.[1] ?? ""
  ).replace(/^ {10}/gm, "");

  const decir = (stderr: string): string => {
    const carpeta = mkdtempSync(join(tmpdir(), "errores-"));
    try {
      writeFileSync(join(carpeta, "e.log"), stderr);
      const r = spawnSync(
        "bash",
        ["-c", `${filtro}\ntipo_de_error "$1"`, "x", join(carpeta, "e.log")],
        { encoding: "utf8" },
      );
      expect(r.status, r.stderr).toBe(0);
      return r.stdout.trim();
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  };

  it.each([
    [
      'ERROR:  duplicate key value violates unique constraint "x"\nDETAIL:  Key (email)=(persona@ejemplo.com) already exists.\n',
      "desconocido",
    ],
    [
      'pg_restore: error: COPY failed for table "persona": ERROR:  null value\nDETAIL:  Failing row contains (Juana Perez, 20-11111111-2).\n',
      "desconocido",
    ],
    [
      "psql:manifiesto.sql:5: ERROR:  23505\nDETAIL:  Key (cuit)=(20-11111111-2) already exists.\n",
      "SQL 23505",
    ],
    [
      'psql: error: connection to server at "ep-x.neon.tech" failed: FATAL:  password authentication failed for user "dueno"\n',
      "conexión o credenciales",
    ],
    ["ERROR:  permission denied for table persona\n", "permiso"],
    // Con `VERBOSITY=verbose` (roles) y con el registro del servidor descartable (`pg_restore`): sale solo el código.
    [
      'psql:/respaldo/roles-sin-postgres.sql:36: ERROR:  42501: permission denied to grant privileges as role "cloud_admin"\nDETAIL:  x\n',
      "SQL 42501",
    ],
    [
      'pg_restore: error: could not execute query\n2026-12-26 14:14:00.000 UTC [62] ERROR:  42P07: relation "persona" already exists\n2026-12-26 14:14:00.000 UTC [62] STATEMENT:  CREATE TABLE persona;\n',
      "SQL 42P07",
    ],
  ])("de %j dice solo «%s»", (stderr, esperado) => {
    expect(decir(stderr)).toBe(esperado);
  });
});

/**
 * La restauración de control falló la primera vez que corrió contra la base real (26/12/2026, «permiso», salida 3): `roles.sql` de Neon no
 * se puede cargar tal cual en un Postgres común. Se ejecuta el comando TAL COMO ESTÁ en los dos workflows sobre un `roles.sql` de esa forma.
 */
describe("los roles de una base de Neon se preparan antes de cargarlos en el Postgres descartable", () => {
  const ORIGEN = [
    "CREATE ROLE cloud_admin;",
    "CREATE ROLE neondb_owner;",
    "CREATE ROLE postgres;",
    "ALTER ROLE postgres WITH NOSUPERUSER INHERIT NOLOGIN;",
    "ALTER ROLE postgres SET search_path TO 'public';",
    "CREATE ROLE postgres_lectura;",
    "GRANT neon_superuser TO neondb_owner WITH INHERIT TRUE GRANTED BY cloud_admin;",
    'GRANT pedernal_app TO neondb_owner WITH ADMIN OPTION, SET FALSE GRANTED BY "rol con espacio";',
    "",
  ].join("\n");

  const comandoDe = (yml: string): string =>
    / {10}(grep -vE '\^\(CREATE\|ALTER\) ROLE postgres[^\n]*\n[^\n]*> roles-sin-postgres\.sql)\n/.exec(
      yml,
    )?.[1] ?? "";

  const preparar = (comando: string): string => {
    const carpeta = mkdtempSync(join(tmpdir(), "roles-"));
    try {
      writeFileSync(join(carpeta, "roles.sql"), ORIGEN);
      const r = spawnSync("bash", ["-eo", "pipefail", "-c", comando], {
        cwd: carpeta,
        encoding: "utf8",
      });
      expect(r.status, r.stderr).toBe(0);
      return readFileSync(join(carpeta, "roles-sin-postgres.sql"), "utf8");
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  };

  it.each(CON_SECRETOS_DE_RESPALDO)(
    "%s: saca lo del rol «postgres» y el otorgante de cada GRANT, y nada más",
    (nombre) => {
      const comando = comandoDe(readFileSync(join(CARPETA, nombre), "utf8"));
      expect(comando).not.toBe("");
      expect(preparar(comando)).toBe(
        [
          "CREATE ROLE cloud_admin;",
          "CREATE ROLE neondb_owner;",
          "CREATE ROLE postgres_lectura;",
          "GRANT neon_superuser TO neondb_owner WITH INHERIT TRUE;",
          "GRANT pedernal_app TO neondb_owner WITH ADMIN OPTION, SET FALSE;",
          "",
        ].join("\n"),
      );
    },
  );

  it.each(CON_SECRETOS_DE_RESPALDO)(
    "%s: el registro dice qué sub-paso falló (roles, volcado o manifiesto)",
    (nombre) => {
      const yml = readFileSync(join(CARPETA, nombre), "utf8");
      for (const marca of [
        'callar_errores "restauracion roles"',
        'sub_paso "restauracion volcado"',
        'sub_paso "restauracion manifiesto"',
      ])
        expect(yml, marca).toContain(marca);
    },
  );
});

describe("el manifiesto que queda sin cifrar en R2", () => {
  it("no lleva personas, roles ni direcciones, tampoco escondidos dentro de una tabla o de la migración", () => {
    const filtro = /'(\{hora_art[^']*)'/.exec(ARCHIVO)?.[1] ?? "";
    const reducido = reducir(filtro);
    expect(reducido["tablas"]).toEqual({ "public.persona": { filas: 3, huella: "99" } });
    expect(reducido["ultima_migracion"]).toEqual({ nombre: "0211_x.sql", checksum: "abc" });
    expect(Object.values(reducido)).not.toContain("usuario-de-prueba");
    // La restauración compara estos dos campos contra la base restaurada.
    expect(Object.keys(reducido)).toEqual(
      expect.arrayContaining(["tablas", "ultima_migracion", "sha256_del_archivo_cifrado"]),
    );
  });
});
