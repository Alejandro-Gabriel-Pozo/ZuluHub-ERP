import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROYECTOS_DE_VERCEL_DE_CLIENTES } from "../../src/adaptadores/vercel/plan-de-variables";

/**
 * `cargar-materias-primas-de-cliente.yml` (noveno flujo de un cliente con base propia, mismo patrón que `cargar-carta-de-cliente.yml`; su lugar en la lista exacta de `workflows-y-neon.test.ts` y en la excepción de `CLAUDE.md` lo decide el dueño): escribe en la base del hotel, pero SOLO a través de los casos de uso del catálogo
 * y del stock, y con un login efímero. Si alguien quita una de estas cerraduras, esta prueba se pone roja. Lee el texto del archivo (no hay un lector de YAML entre las dependencias); `zizmor` (job «flujos» del CI)
 * revisa el resto. Cada propiedad trae su VIOLACIÓN INYECTADA: una versión rota del archivo que `problemasDe` tiene que marcar con ese código. Previene: un cliente fuera de la lista cerrada, una carga sin
 * la aprobación del dueño o sin su frase, una carga desde una rama que no es main, SQL o DDL escrito en el workflow (la DDL vive en un solo adaptador con su propia prueba), otra credencial (Neon, Vercel,
 * plataforma), un archivo de materias primas que no es el del cliente, una base sin migrar, un candado de host que falta y un secreto o una entrada dentro de un `run:`.
 */

const LEER = (nombre: string) =>
  readFileSync(join(import.meta.dirname, "../../.github/workflows", nombre), "utf8");
const CARGA = LEER("cargar-materias-primas-de-cliente.yml");

const sinComentarios = (texto: string) =>
  texto
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");

const opcionesDe = (texto: string, entrada: string) => {
  const bloque =
    new RegExp(`${entrada}:\\n(?:.*\\n)*?\\s+options:\\n((?:\\s+(?:- .*|#.*)\\n)+)`).exec(
      texto,
    )?.[1] ?? "";
  return bloque
    .split("\n")
    .map((l) => /^\s+- (\S+)$/.exec(l)?.[1])
    .filter((o): o is string => o !== undefined);
};

/** Las líneas `run:` (y su bloque) de todos los pasos: ahí no puede haber expresiones `${{ … }}`. */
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

const pasosDe = (texto: string) =>
  texto
    .slice(texto.indexOf("\n  cargar:\n"))
    .split(/\n {6}- /)
    .slice(1)
    .map((bloque) => ({
      nombre: /name: (.+)/.exec(bloque)?.[1] ?? /uses: (\S+)/.exec(bloque)?.[1] ?? "",
      texto: bloque,
    }));

const CODIGOS = new Set<string>();

function problemasDeLaCarga(texto: string): string[] {
  const limpio = sinComentarios(texto);
  const problemas: string[] = [];
  const exigir = (codigo: string, cumple: boolean) => {
    CODIGOS.add(codigo);
    if (!cumple) problemas.push(codigo);
  };
  const dentroDeOn = texto.slice(texto.indexOf("on:\n"), texto.indexOf("\npermissions:"));
  exigir(
    "solo-a-mano",
    JSON.stringify(dentroDeOn.match(/^ {2}[a-z_]+:/gm)) === '["  workflow_dispatch:"]',
  );
  exigir(
    "tres-entradas-ambiente-modo-y-frase",
    JSON.stringify(dentroDeOn.match(/^ {6}[a-z_]+:$/gm)) ===
      '["      ambiente:","      modo:","      confirmacion:"]',
  );
  const clientes = Object.keys(PROYECTOS_DE_VERCEL_DE_CLIENTES);
  exigir(
    "ambiente-es-la-lista-cerrada-de-clientes",
    JSON.stringify(opcionesDe(texto, "ambiente")) === JSON.stringify(clientes),
  );
  exigir(
    "modo-es-ver-o-aplicar",
    JSON.stringify(opcionesDe(texto, "modo")) === JSON.stringify(["ver", "aplicar"]),
  );
  exigir("solo-desde-main", /"\$REF" != "refs\/heads\/main"/.test(texto));
  exigir(
    "aplicar-exige-la-frase-del-cliente",
    /aplicar\)[\s\S]*?if \[ "\$\{CONFIRMACION% \*\}" != "\$esperado" \]/.test(texto) &&
      /grep -Eq '\^\[0-9a-f\]\{8\}\$'/.test(texto) &&
      clientes.every((c) =>
        texto.includes(`${c}) esperado="CARGAR MATERIAS PRIMAS ${c.toUpperCase()}"`),
      ),
  );
  exigir(
    "environment-del-cliente-con-revisor",
    /^ {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}$/m.test(texto),
  );
  exigir(
    "validar-sin-permisos-ni-secretos",
    /\n {2}validar:[\s\S]*?permissions: \{\}/.test(texto) &&
      !texto.slice(0, texto.indexOf("\n  cargar:\n")).includes("secrets."),
  );
  exigir("permisos-solo-lectura", /^permissions:\n {2}contents: read$/m.test(texto));
  exigir(
    "comparte-el-grupo-de-migrar",
    /group: migrar-\$\{\{ inputs\.ambiente \}\}/.test(limpio) &&
      /cancel-in-progress: false/.test(limpio),
  );
  exigir("sin-expresiones-en-run", !/\$\{\{/.test(textoDeLosRun(texto)));
  exigir(
    "acciones-fijadas-por-sha",
    [...limpio.matchAll(/uses: (\S+)/g)].length > 0 &&
      [...limpio.matchAll(/uses: (\S+)/g)].every((m) => /@[0-9a-f]{40}$/.test(m[1] as string)),
  );
  exigir("checkout-sin-credenciales", /persist-credentials: false/.test(limpio));
  exigir("npm-ci-sin-scripts", /npm ci --omit=dev --ignore-scripts/.test(limpio));
  exigir(
    "exige-base-al-dia",
    /npm run migrar -- --ver/.test(limpio) && /! grep -q "la base está al día"/.test(limpio),
  );
  exigir("no-migra", !/migrar -- --aplicar|migrar -- aplicar/.test(limpio));
  const secretos = [...limpio.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1] as string);
  exigir(
    "solo-la-cadena-del-dueno",
    secretos.length > 0 && secretos.every((s) => s === "PEDERNAL_DB_DUENO_DIRECTA"),
  );
  exigir("secretos-solo-en-env", !/\$\{\{ *secrets\./.test(textoDeLosRun(texto)));
  exigir("sin-neon", !/NEON_|neonctl|console\.neon\.tech/.test(limpio));
  exigir("sin-login-de-plataforma-ni-vercel", !/login-temporal|VERCEL|plataforma:/i.test(limpio));
  // El workflow no escribe en la base por su cuenta: ni SQL ni DDL (la del login efímero vive en `rol-efimero-de-carga.ts`, con su prueba).
  exigir(
    "sin-sql-ni-ddl-en-el-workflow",
    !/\bpsql\b|\b(INSERT|UPDATE|DELETE)\b|\b(CREATE|DROP|ALTER)\s+(ROLE|TABLE|SCHEMA|DATABASE)\b|\bGRANT\b|\bREVOKE\b/i.test(
      limpio,
    ),
  );
  const pasos = pasosDe(texto);
  const conCarga = pasos.filter((p) => /npm run materias-primas:cargar/.test(p.texto));
  exigir(
    "un-solo-paso-de-carga-con-el-archivo-del-cliente",
    conCarga.length === 1 &&
      /npm run materias-primas:cargar -- "\$AMBIENTE" "\$MODO" "scripts\/clientes\/\$\{AMBIENTE#cliente-\}-materias-primas\.json" \$\{EMPRESA:\+"--empresa=\$EMPRESA"\}/.test(
        conCarga[0]?.texto ?? "",
      ),
  );
  exigir(
    "candado-de-host-en-el-paso-con-la-cadena",
    conCarga.length === 1 &&
      (conCarga[0]?.texto ?? "").includes(
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}",
      ) &&
      (conCarga[0]?.texto ?? "").includes(
        "PEDERNAL_DB_MIGRACIONES: ${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}",
      ),
  );
  const i = (parte: string) => pasos.findIndex((x) => x.nombre.includes(parte));
  const orden = [
    "Comprobar que el Environment",
    "La base tiene que estar al día",
    "Cargar las materias primas",
  ].map(i);
  exigir(
    "orden-de-los-pasos",
    orden.every((p, k) => p >= 0 && (k === 0 || (orden[k - 1] as number) < p)),
  );
  exigir("la-carga-no-se-saltea-por-condicion", !pasos.some((p) => /\n\s+if: /.test(p.texto)));
  return problemas;
}

/** Cada violación inyectada: el texto roto tiene que marcar EXACTAMENTE ese código. */
const VIOLACIONES: Array<[string, (t: string) => string]> = [
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  [
    "tres-entradas-ambiente-modo-y-frase",
    (t) =>
      t.replace(
        "      confirmacion:\n",
        "      confirmacion:\n        type: string\n      archivo:\n",
      ),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-clientes",
    (t) =>
      t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - produccion\n"),
  ],
  [
    "modo-es-ver-o-aplicar",
    (t) => t.replace("          - aplicar\n", "          - aplicar\n          - borrar\n"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  [
    "aplicar-exige-la-frase-del-cliente",
    (t) => t.replace('if [ "${CONFIRMACION% *}" != "$esperado" ]', 'if [ -z "$CONFIRMACION" ]'),
  ],
  [
    "aplicar-exige-la-frase-del-cliente",
    (t) => t.replace("grep -Eq '^[0-9a-f]{8}$'", "grep -Eq '.*'"),
  ],
  [
    "aplicar-exige-la-frase-del-cliente",
    (t) => t.replace('esperado="CARGAR MATERIAS PRIMAS CLIENTE-HDN"', 'esperado="ok"'),
  ],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace(
        "environment: ${{ needs.validar.outputs.ambiente }}",
        "environment: ${{ inputs.ambiente }}",
      ),
  ],
  [
    "validar-sin-permisos-ni-secretos",
    (t) => t.replace("    permissions: {}\n", "    permissions:\n      contents: write\n"),
  ],
  [
    "permisos-solo-lectura",
    (t) =>
      t.replace(
        "permissions:\n  contents: read\n\nconcurrency",
        "permissions: write-all\n\nconcurrency",
      ),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) =>
      t.replace("group: migrar-${{ inputs.ambiente }}", "group: cargar-${{ inputs.ambiente }}"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("cancel-in-progress: false", "cancel-in-progress: true"),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        "run: npm run materias-primas:cargar --",
        'run: echo "${{ inputs.confirmacion }}" && npm run materias-primas:cargar --',
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v4"),
  ],
  [
    "checkout-sin-credenciales",
    (t) => t.replace("persist-credentials: false", "persist-credentials: true"),
  ],
  ["npm-ci-sin-scripts", (t) => t.replace("npm ci --omit=dev --ignore-scripts", "npm ci")],
  ["exige-base-al-dia", (t) => t.replace('! grep -q "la base está al día"', "! grep -q ok")],
  ["no-migra", (t) => t.replace("npm run migrar -- --ver |", "npm run migrar -- --aplicar |")],
  [
    "solo-la-cadena-del-dueno",
    (t) =>
      t.replace(
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n          OTRA: ${{ secrets.PEDERNAL_VERCEL_TOKEN }}\n",
      ),
  ],
  [
    "secretos-solo-en-env",
    (t) =>
      t.replace(
        "run: npm ci --omit=dev",
        'run: echo "${{ secrets.PEDERNAL_DB_DUENO_DIRECTA }}" && npm ci --omit=dev',
      ),
  ],
  [
    "sin-neon",
    (t) =>
      t.replace(
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n          X: ${{ vars.NEON_PROJECT_ID }}\n",
      ),
  ],
  [
    "sin-login-de-plataforma-ni-vercel",
    (t) =>
      t.replace(
        "      - name: Cargar las materias primas",
        "      - name: Abrir\n        run: npm run plataforma:login-temporal -- abrir sin-clave-propia\n      - name: Cargar las materias primas",
      ),
  ],
  [
    "sin-sql-ni-ddl-en-el-workflow",
    (t) =>
      t.replace(
        "      - name: Cargar las materias primas",
        '      - name: SQL\n        run: psql "$X" -c "insert into producto values (1)"\n      - name: Cargar las materias primas',
      ),
  ],
  [
    "sin-sql-ni-ddl-en-el-workflow",
    (t) =>
      t.replace(
        "      - name: Cargar las materias primas",
        '      - name: DDL\n        run: echo "CREATE ROLE x"\n      - name: Cargar las materias primas',
      ),
  ],
  [
    "un-solo-paso-de-carga-con-el-archivo-del-cliente",
    (t) =>
      t.replace(
        '"scripts/clientes/${AMBIENTE#cliente-}-materias-primas.json"',
        '"scripts/clientes/otro.json"',
      ),
  ],
  [
    "un-solo-paso-de-carga-con-el-archivo-del-cliente",
    (t) =>
      t.replace(
        "      - name: Cargar las materias primas",
        '      - name: Otra carga\n        run: npm run materias-primas:cargar -- "$AMBIENTE" "$MODO" "scripts/clientes/${AMBIENTE#cliente-}-materias-primas.json"\n      - name: Cargar las materias primas',
      ),
  ],
  [
    "candado-de-host-en-el-paso-con-la-cadena",
    // Se quita la variable del ÚLTIMO paso (el de la carga), no del chequeo del Environment.
    (t) => {
      const linea = "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n";
      const k = t.lastIndexOf(linea);
      return t.slice(0, k) + t.slice(k + linea.length);
    },
  ],
  [
    "orden-de-los-pasos",
    (t) =>
      t.replace(
        "      - name: La base tiene que estar al día",
        "      - name: Cargar las materias primas de prueba\n        run: echo x\n      - name: La base tiene que estar al día",
      ),
  ],
  [
    "la-carga-no-se-saltea-por-condicion",
    (t) =>
      t.replace(
        "        run: npm run materias-primas:cargar --",
        "        if: always()\n        run: npm run materias-primas:cargar --",
      ),
  ],
];

describe("cargar-materias-primas-de-cliente.yml: las cerraduras", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDeLaCarga(CARGA)).toEqual([]);
  });

  it("el flujo existe una sola vez, con su frase por cliente y el ambiente de la lista cerrada", () => {
    expect(CARGA).toContain("name: Cargar las materias primas de un cliente");
    for (const cliente of Object.keys(PROYECTOS_DE_VERCEL_DE_CLIENTES)) {
      expect(CARGA).toContain(
        `${cliente}) esperado="CARGAR MATERIAS PRIMAS ${cliente.toUpperCase()}"`,
      );
    }
  });

  describe("violaciones inyectadas: cada una se detecta con su código", () => {
    it.each(VIOLACIONES.map(([codigo, romper], n) => [n, codigo, romper] as const))(
      "#%i «%s»",
      (_n, codigo, romper) => {
        const roto = romper(CARGA);
        expect(roto, "la violación inyectada no cambió el archivo").not.toBe(CARGA);
        expect(problemasDeLaCarga(roto)).toContain(codigo);
      },
    );

    it("cada código que la prueba exige tiene al menos una violación inyectada", () => {
      const cubiertos = new Set(VIOLACIONES.map(([codigo]) => codigo));
      expect([...CODIGOS].filter((c) => !cubiertos.has(c))).toEqual([]);
    });
  });
});
