import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `probar-restauracion-de-cliente.yml`: prueba de verdad de una copia de seguridad de `cliente-hdn` o, desde el 14/12/2026 (dueño, «Si lo
 * apruebo y mergear...»), de `produccion` (bajarla de R2, descifrarla, restaurarla
 * en un `postgres:18` descartable del runner y comparar con su manifiesto). A diferencia de `respaldar-cliente.yml`, este workflow NO tiene
 * la cadena del dueño ni habla con Neon: por eso no necesita la excepción de `CLAUDE.md`. Previene: que una prueba de restauración termine
 * usando la cadena de Neon por error (dejaría de ser «sin tocar producción»), que se restaure sin comprobar el sha-256 primero, o que corra
 * programada.
 */

const ARCHIVO = readFileSync(
  join(import.meta.dirname, "../../.github/workflows/probar-restauracion-de-cliente.yml"),
  "utf8",
);

const RESPALDO = readFileSync(
  join(import.meta.dirname, "../../.github/workflows/respaldar-cliente.yml"),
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

/** Los ambientes cuya copia se prueba, cada uno con su frase EXACTA y su prefijo en R2 (los mismos que `respaldar-cliente.yml`). */
const AMBIENTES_PERMITIDOS: Readonly<Record<string, { frase: string; codigo: string }>> = {
  "cliente-hdn": { frase: "PROBAR RESTAURACION CLIENTE-HDN", codigo: "hdn" },
  produccion: { frase: "PROBAR RESTAURACION PRODUCCION", codigo: "produccion" },
};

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
    JSON.stringify([...limpio.matchAll(/^ {10}- (\S+)$/gm)].map((m) => m[1])) ===
      JSON.stringify(Object.keys(AMBIENTES_PERMITIDOS)),
  );
  const casos = [
    ...limpio.matchAll(/^ {12}([a-z][a-z0-9-]*)\) esperado="([^"]*)"; codigo="([a-z0-9-]*)" ;;$/gm),
  ].map((m) => [m[1] as string, { frase: m[2] as string, codigo: m[3] as string }] as const);
  exigir(
    "frase-exacta-por-ambiente",
    JSON.stringify(Object.fromEntries(casos)) === JSON.stringify(AMBIENTES_PERMITIDOS) &&
      /^ {12}\*\) echo "::error::Ambiente no permitido\."; exit 1 ;;$/m.test(limpio) &&
      /if \[ "\$CONFIRMACION" != "\$esperado" \]; then/.test(limpio),
  );
  // Solo copias de SU prefijo: «ultima» se busca bajo `respaldos/$CODIGO/` y un prefijo explícito tiene que tener la forma exacta de ESTE
  // ambiente (lista de permitidos), así una corrida de un ambiente nunca restaura la copia de otro.
  exigir(
    "copia-solo-del-prefijo-del-ambiente",
    /--prefix "respaldos\/\$CODIGO\/"/.test(limpio) &&
      limpio.includes(
        '[ "$COPIA" != "ultima" ] && ! [[ "$COPIA" =~ ^respaldos/${codigo}/[0-9]{4}/[0-9]{2}/${codigo}_[0-9]{8}-[0-9]{6}-ART_c[0-9a-f]{12}$ ]]; then',
      ) &&
      /- id: validar\n {8}shell: bash\n/.test(limpio) &&
      ![...textoDeLosRun(texto).matchAll(/respaldos\/[^$\s"]/g)].length,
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

  // El repositorio es público: ni filas, ni huellas, ni el texto de un error en el registro; nada sube sin cifrar.
  const subidas = [...limpio.matchAll(/^ {10}path: (.*)$/gm)].map((m) => m[1] as string);
  exigir(
    "solo-se-suben-archivos-cifrados",
    subidas.every((r) => r.endsWith(".tar.gpg")) && !/^ {10}path: \|/m.test(limpio),
  );
  exigir("sin-diff-de-filas-en-el-registro", !/\bdiff </.test(limpio));
  const pasos = limpio.split(/\n(?= {6}- )/);
  exigir(
    "errores-de-la-base-fuera-del-registro",
    [
      "Restaurar en un postgres",
      "Comprobar que el repositorio lee la copia",
      "Ensayo: restaurar",
      "Ensayo: aplicar",
    ].every((n) => /callar_errores "[a-z ]+"\n/.test(pasos.find((x) => x.includes(n)) ?? "")),
  );
  const conLaFrase = pasos.filter((x) => x.includes("secrets.PEDERNAL_RESPALDO_FRASE"));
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
  // El filtro de errores es UNO: el mismo texto que en el respaldo (que es donde se prueba con salidas de ejemplo).
  const filtro = (yml: string) => /<<'SIN_DATOS'\n([\s\S]*?)\n {10}SIN_DATOS\n/.exec(yml)?.[1];
  exigir(
    "mismo-filtro-de-errores-que-el-respaldo",
    filtro(texto) !== undefined && filtro(texto) === filtro(RESPALDO),
  );

  // El ensayo de migraciones (opcional): apagado de fábrica, solo contra el descartable, como el dueño real sin superusuario, sin cantidades en claro.
  exigir(
    "ensayo-apagado-de-fabrica",
    /ensayar_migraciones:\n(?: {8}[^\n]*\n)*? {8}default: false\n/.test(texto),
  );
  const delEnsayo = limpio.split(/\n(?= {6}- )/).filter((p) => /name: "Ensayo:/.test(p));
  exigir(
    "ensayo-solo-si-se-pide",
    delEnsayo.length === 5 &&
      delEnsayo.every((p) =>
        /if: (?:always\(\) && )?(?:needs\.validar\.outputs\.ensayar == 'true'|steps\.cifrar\.outputs\.hay == 'true')/.test(
          p,
        ),
      ),
  );
  // Lo único que no se restaura, declarado: los privilegios por defecto de `cloud_admin`. Ensanchar el filtro escondería permisos que las migraciones sí necesitan.
  exigir(
    "ensayo-omite-solo-los-privilegios-por-defecto-de-cloud-admin",
    limpio.includes(
      "grep -vE '^[0-9]+; [0-9]+ [0-9]+ DEFAULT ACL .* cloud_admin$' lista-completa.txt > lista-del-ensayo.txt",
    ) &&
      limpio.split("lista-del-ensayo.txt").length === 4 &&
      limpio.includes('--use-list=/respaldo/lista-del-ensayo.txt --no-owner --role="$dueno"'),
  );
  // El conteo es lo único que muestra cantidades en el registro público (DEC-CI-016): corre SOLO el script (que impone la forma), sin frase ni claves, contra el descartable.
  const conteo = delEnsayo.find((p) => /name: "Ensayo: contar/.test(p)) ?? "";
  exigir(
    "conteo-solo-por-el-script-contra-el-descartable",
    /run: \|\n {10}set -eu\n {10}\. "\$RUNNER_TEMP\/sin-datos\.sh"; callar_errores "ensayo conteo"\n {10}npm run --silent contar-en-copia\n {8}env:\n {10}PEDERNAL_ENSAYO_SUPERUSUARIO: "postgresql:\/\/postgres:pedernal_descartable@127\.0\.0\.1:5543\/hdn_ensayo"\n*$/.test(
      conteo,
    ),
  );
  exigir(
    "ensayo-como-dueno-sin-superusuario",
    limpio.includes('--no-owner --role="$dueno" --exit-on-error /respaldo/base.dump') &&
      limpio.includes('[ "$dueno" = "postgres" ]') &&
      limpio.includes("PEDERNAL_DB_MIGRACIONES: ${{ env.ENSAYO_URL_DEL_DUENO }}"),
  );
  exigir(
    "ensayo-solo-contra-el-descartable",
    /ENSAYO_URL_DEL_DUENO=postgresql:\/\/\$dueno:\$clave@127\.0\.0\.1:5543\/hdn_ensayo" >> "\$GITHUB_ENV"/.test(
      limpio,
    ) &&
      /PEDERNAL_ENSAYO_SUPERUSUARIO: "postgresql:\/\/postgres:[^@]+@127\.0\.0\.1:5543\/hdn_ensayo"/.test(
        limpio,
      ) &&
      !/--aplicar|--preparar-roles/.test(limpio),
  );
  const informes = [...limpio.matchAll(/^ {10}path: (.*)$/gm)].map((m) => m[1]);
  exigir(
    "ensayo-sube-solo-el-informe-cifrado",
    informes.includes("${{ runner.temp }}/restauracion/informe-del-ensayo.tar.gpg") &&
      /--symmetric --cipher-algo AES256/.test(limpio),
  );
  exigir(
    "ensayo-sin-salida-de-pg-restore-en-el-registro",
    limpio.includes("/respaldo/base.dump > restauracion-del-ensayo.log 2>&1; then"),
  );

  exigir(
    "ensayo-el-dueno-sale-del-manifiesto-cifrado",
    limpio.includes(`dueno="$(tar -xOf archivo.tar manifiesto.json | jq -r '.rol // empty')"`),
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
  ["ambiente-es-la-lista-cerrada-de-un-cliente", (t) => t.replace("          - produccion\n", "")],
  [
    "frase-exacta-por-ambiente",
    (t) => t.replace('esperado="PROBAR RESTAURACION PRODUCCION"', 'esperado="PROBAR RESTAURACION"'),
  ],
  ["frase-exacta-por-ambiente", (t) => t.replace('codigo="produccion" ;;', 'codigo="hdn" ;;')],
  [
    "frase-exacta-por-ambiente",
    (t) =>
      t.replace(
        '            *) echo "::error::Ambiente no permitido."; exit 1 ;;',
        '            *) esperado="$CONFIRMACION"; codigo="hdn" ;;',
      ),
  ],
  [
    "copia-solo-del-prefijo-del-ambiente",
    (t) => t.replace('--prefix "respaldos/$CODIGO/"', '--prefix "respaldos/"'),
  ],
  [
    "copia-solo-del-prefijo-del-ambiente",
    (t) => t.replace("^respaldos/${codigo}/[0-9]{4}", "^respaldos/[a-z]+/[0-9]{4}"),
  ],
  [
    "copia-solo-del-prefijo-del-ambiente",
    (t) => t.replace("      - id: validar\n        shell: bash\n", "      - id: validar\n"),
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
  [
    "solo-se-suben-archivos-cifrados",
    (t) =>
      t.replace("path: ${{ runner.temp }}/errores.tar.gpg", "path: ${{ runner.temp }}/errores"),
  ],
  [
    "sin-diff-de-filas-en-el-registro",
    (t) =>
      t.replace(
        "jq -n -r --slurpfile a manifiesto.json",
        "diff <(jq . manifiesto.json) <(true)\n            jq -n -r --slurpfile a manifiesto.json",
      ),
  ],
  [
    "errores-de-la-base-fuera-del-registro",
    (t) => t.replace('callar_errores "restauracion roles"\n', "true\n"),
  ],
  [
    "conteo-solo-por-el-script-contra-el-descartable",
    (t) =>
      t.replace(
        "          npm run --silent contar-en-copia\n",
        '          npm run --silent contar-en-copia\n          cat "$RUNNER_TEMP/restauracion/manifiesto.json"\n',
      ),
  ],
  [
    "ensayo-omite-solo-los-privilegios-por-defecto-de-cloud-admin",
    (t) => t.replace("DEFAULT ACL .* cloud_admin$'", "ACL .*$'"),
  ],
  [
    "la-frase-nunca-al-registro",
    (t) => t.replace("tar -xf archivo.tar base.dump roles.sql", 'echo "$PEDERNAL_RESPALDO_FRASE"'),
  ],
  ["mismo-filtro-de-errores-que-el-respaldo", (t) => t.replace('echo "desconocido"', 'cat "$1"')],
  [
    "ensayo-apagado-de-fabrica",
    (t) => t.replace("        default: false\n", "        default: true\n"),
  ],
  [
    "ensayo-solo-si-se-pide",
    (t) => t.replace("        if: needs.validar.outputs.ensayar == 'true'\n", ""),
  ],
  [
    "ensayo-como-dueno-sin-superusuario",
    (t) => t.replace('--no-owner --role="$dueno" --exit-on-error', "--no-owner --exit-on-error"),
  ],
  [
    "ensayo-solo-contra-el-descartable",
    (t) => t.replace("npm run --silent ensayar-migraciones", "npm run migrar -- --aplicar"),
  ],
  [
    "ensayo-sube-solo-el-informe-cifrado",
    (t) => t.replace("/restauracion/informe-del-ensayo.tar.gpg", "/restauracion"),
  ],
  [
    "ensayo-sin-salida-de-pg-restore-en-el-registro",
    (t) => t.replace(" > restauracion-del-ensayo.log 2>&1; then", "; then"),
  ],
  [
    "ensayo-el-dueno-sale-del-manifiesto-cifrado",
    (t) =>
      t.replace(
        "tar -xOf archivo.tar manifiesto.json | jq -r '.rol // empty'",
        "jq -r '.rol // empty' manifiesto.json",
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

/**
 * El ensayo falló contra la copia real (26/12/2026): `pg_restore` como el dueño sin superusuario no puede ejecutar `ALTER DEFAULT PRIVILEGES FOR ROLE cloud_admin`. Se corre el filtro TAL COMO ESTÁ
 * en el workflow sobre una lista de `pg_restore -l`.
 */
describe("lo que el ensayo deja sin restaurar", () => {
  it("saca solo los privilegios por defecto de cloud_admin", () => {
    const filtro = /grep -vE '([^']+)' lista-completa\.txt/.exec(ARCHIVO)?.[1];
    expect(filtro).toBeDefined();
    const quedan = [
      "3457; 826 16411 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES neondb_owner",
      "3458; 0 0 ACL public TABLE persona cloud_admin",
      "215; 1259 16390 TABLE public cloud_admin neondb_owner",
    ];
    const salen = [
      "3455; 826 16409 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES cloud_admin",
      "3456; 826 16410 DEFAULT ACL public DEFAULT PRIVILEGES FOR SEQUENCES cloud_admin",
    ];
    const lineas = [...salen, ...quedan];
    expect(lineas.filter((l) => !new RegExp(filtro as string).test(l))).toEqual(quedan);
  });

  it("el registro dice qué sub-paso del ensayo falló y el código, sin el texto del error", () => {
    expect(ARCHIVO).toContain('callar_errores "ensayo roles"');
    expect(ARCHIVO).toContain('sub_paso "ensayo volcado"');
    expect(ARCHIVO).toMatch(
      /restauracion-del-ensayo\.log 2>&1; then\n\s+docker logs pedernal_restauracion_control 2>&1 \| grep -E/,
    );
  });
});
