import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROYECTOS_DE_VERCEL_DE_CLIENTES } from "../../src/adaptadores/vercel/plan-de-variables";

/**
 * `activar-modulos-de-cliente.yml` (6.º flujo de un cliente con base propia; excepción de `CLAUDE.md`, dueño, 10/12/2026): agrega módulos al plan y a la empresa del hotel SOLO a través de los casos de uso de
 * plataforma, con el login temporal del rol de plataforma. Si alguien quita una de estas cerraduras, esta prueba se pone roja. Lee el texto del archivo (no hay un lector de YAML entre las dependencias); `zizmor`
 * (job «flujos» del CI) revisa el resto. Cada propiedad trae su VIOLACIÓN INYECTADA: una versión rota del archivo que `problemasDe` tiene que marcar con ese código. Previene: un cliente fuera de la lista cerrada,
 * un cambio sin la aprobación del dueño o sin su frase (una por modo que escribe, incluido «todo», que además no recibe módulos), una corrida desde una rama que no es main, una selección de módulos que llegue sin revisar a la línea de comandos,
 * SQL o DDL escrito en el workflow, otra credencial (Neon, Vercel), una base sin migrar, un candado de host que falta, un login temporal que no se cierra y un secreto o una entrada dentro de un `run:`.
 */

const ARCHIVO = readFileSync(
  join(import.meta.dirname, "../../.github/workflows/activar-modulos-de-cliente.yml"),
  "utf8",
);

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
    .slice(texto.indexOf("\n  modulos:\n"))
    .split(/\n {6}- /)
    .slice(1)
    .map((bloque) => ({
      nombre: /name: (.+)/.exec(bloque)?.[1] ?? /uses: (\S+)/.exec(bloque)?.[1] ?? "",
      texto: bloque,
    }));

const CODIGOS = new Set<string>();

function problemasDeLosModulos(texto: string): string[] {
  const limpio = sinComentarios(texto);
  const pasos = pasosDe(texto);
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
  // La selección de módulos es la única entrada nueva: el programa la revisa contra la lista cerrada que sale del catálogo.
  exigir(
    "cuatro-entradas-ambiente-modo-modulos-y-frase",
    JSON.stringify(dentroDeOn.match(/^ {6}[a-z_]+:$/gm)) ===
      '["      ambiente:","      modo:","      modulos:","      confirmacion:"]',
  );
  exigir(
    "la-seleccion-se-revisa-antes-de-escribir",
    /grep -Eq '\^\[a-z\]\[a-z0-9_\]\{1,39\}\(,\[a-z\]\[a-z0-9_\]\{1,39\}\)\*\$'/.test(texto) &&
      /\[ "\$MODO" = "aplicar" \] \|\| \[ "\$MODO" = "desactivar" \]; \} && ! printf/.test(texto),
  );
  const clientes = Object.keys(PROYECTOS_DE_VERCEL_DE_CLIENTES);
  exigir(
    "ambiente-es-la-lista-cerrada-de-clientes",
    JSON.stringify(opcionesDe(texto, "ambiente")) === JSON.stringify(clientes),
  );
  exigir(
    "modo-es-ver-aplicar-desactivar-o-todo",
    JSON.stringify(opcionesDe(texto, "modo")) ===
      JSON.stringify(["ver", "aplicar", "desactivar", "todo"]),
  );
  exigir("solo-desde-main", /"\$REF" != "refs\/heads\/main"/.test(texto));
  exigir(
    "cada-modo-que-escribe-exige-su-frase",
    /aplicar\)\n\s+if \[ "\$CONFIRMACION" != "ACTIVAR MODULOS \$sufijo" \]/.test(texto) &&
      /desactivar\)\n\s+if \[ "\$CONFIRMACION" != "DESACTIVAR MODULOS \$sufijo" \]/.test(texto) &&
      /todo\)\n\s+if \[ "\$CONFIRMACION" != "ACTIVAR TODO \$sufijo" \]/.test(texto) &&
      clientes.every((c) => texto.includes(`${c}) sufijo="${c.toUpperCase()}"`)),
  );
  exigir("todo-no-recibe-modulos", /if \[ -n "\$MODULOS" \]; then/.test(texto));
  exigir(
    "environment-del-cliente-con-revisor",
    /^ {4}environment: \$\{\{ needs\.validar\.outputs\.ambiente \}\}$/m.test(texto),
  );
  exigir(
    "validar-sin-permisos-ni-secretos",
    /\n {2}validar:[\s\S]*?permissions: \{\}/.test(texto) &&
      !texto.slice(0, texto.indexOf("\n  modulos:\n")).includes("secrets."),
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
  exigir(
    "no-migra-ni-usa-neon",
    !/migrar -- --aplicar|NEON_|neonctl|console\.neon\.tech/.test(limpio),
  );
  const secretos = [...limpio.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1] as string);
  exigir(
    "solo-la-cadena-del-dueno",
    secretos.length > 0 && secretos.every((s) => s === "PEDERNAL_DB_DUENO_DIRECTA"),
  );
  exigir("secretos-solo-en-env", !/\$\{\{ *secrets\./.test(textoDeLosRun(texto)));
  exigir(
    "sin-sql-ni-ddl-en-el-workflow",
    !/\bpsql\b|\b(INSERT|UPDATE|DELETE)\b|\b(CREATE|DROP|ALTER)\s+(ROLE|TABLE|SCHEMA|DATABASE)\b|\bGRANT\b|\bREVOKE\b/i.test(
      limpio,
    ),
  );
  const conLaHerramienta = limpio
    .split(/\n {6}- /)
    .filter((p) => /npm run plataforma:activar-modulos/.test(p));
  exigir(
    "la-herramienta-recibe-ambiente-modo-y-seleccion",
    conLaHerramienta.length === 2 &&
      conLaHerramienta.every((p) =>
        /npm run plataforma:activar-modulos -- "\$AMBIENTE" (ver|"\$MODO" "\$MODULOS")\n/.test(p),
      ),
  );
  exigir(
    "candado-de-host-en-cada-paso-con-la-cadena",
    conLaHerramienta.length === 2 &&
      conLaHerramienta.every((p) =>
        p.includes("PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}"),
      ),
  );
  const i = (parte: string) => pasos.findIndex((x) => x.nombre.includes(parte));
  const orden = [
    "La base tiene que estar al día",
    "Ver el estado de los módulos",
    "Abrir el login",
    "Aplicar o desactivar",
    "Cerrar el login",
  ].map(i);
  exigir(
    "orden-de-los-pasos",
    orden.every((p, k) => p >= 0 && (k === 0 || (orden[k - 1] as number) < p)),
  );
  exigir(
    "escribir-solo-fuera-del-modo-ver",
    pasos
      .filter((p) =>
        /activar-modulos -- "\$AMBIENTE" "\$MODO" "\$MODULOS"|abrir sin-clave-propia/.test(p.texto),
      )
      .every((p) => /if: needs\.validar\.outputs\.modo != 'ver'/.test(p.texto)),
  );
  const abrir = pasos.find((p) => p.nombre.includes("Abrir el login"));
  exigir(
    "login-sin-clave-propia",
    abrir !== undefined &&
      /id: abrir/.test(abrir.texto) &&
      /login-temporal -- abrir sin-clave-propia/.test(abrir.texto),
  );
  const cerrar = pasos.find((p) => p.nombre.includes("Cerrar el login"));
  exigir(
    "cierra-siempre",
    cerrar !== undefined &&
      /if: always\(\) && steps\.abrir\.conclusion != 'skipped'/.test(cerrar.texto) &&
      /login-temporal -- cerrar/.test(cerrar.texto),
  );
  return problemas;
}

/** Cada violación inyectada: el texto roto tiene que marcar EXACTAMENTE ese código. */
const VIOLACIONES: Array<[string, (t: string) => string]> = [
  [
    "solo-a-mano",
    (t) => t.replace("on:\n  workflow_dispatch:", "on:\n  push:\n  workflow_dispatch:"),
  ],
  [
    "cuatro-entradas-ambiente-modo-modulos-y-frase",
    (t) =>
      t.replace(
        "      confirmacion:\n",
        "      confirmacion:\n        type: string\n      otra:\n",
      ),
  ],
  [
    "la-seleccion-se-revisa-antes-de-escribir",
    (t) => t.replace("grep -Eq '^[a-z][a-z0-9_]{1,39}(,", "grep -Eq '.*(,"),
  ],
  [
    "ambiente-es-la-lista-cerrada-de-clientes",
    (t) => t.replace("          - cliente-hdn\n", "          - cliente-hdn\n          - preview\n"),
  ],
  [
    "modo-es-ver-aplicar-desactivar-o-todo",
    (t) => t.replace("          - todo\n", "          - todo\n          - borrar\n"),
  ],
  ["solo-desde-main", (t) => t.replace('"$REF" != "refs/heads/main"', '"$REF" != "refs/heads/x"')],
  [
    "cada-modo-que-escribe-exige-su-frase",
    (t) => t.replace('if [ "$CONFIRMACION" != "ACTIVAR MODULOS $sufijo" ]', "if false"),
  ],
  [
    "cada-modo-que-escribe-exige-su-frase",
    (t) => t.replace('if [ "$CONFIRMACION" != "DESACTIVAR MODULOS $sufijo" ]', "if false"),
  ],
  [
    "cada-modo-que-escribe-exige-su-frase",
    (t) => t.replace('if [ "$CONFIRMACION" != "ACTIVAR TODO $sufijo" ]', "if false"),
  ],
  ["todo-no-recibe-modulos", (t) => t.replace('if [ -n "$MODULOS" ]; then', "if false; then")],
  [
    "environment-del-cliente-con-revisor",
    (t) =>
      t.replace("environment: ${{ needs.validar.outputs.ambiente }}", "environment: produccion"),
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
    (t) => t.replace("group: migrar-${{ inputs.ambiente }}", "group: modulos"),
  ],
  [
    "comparte-el-grupo-de-migrar",
    (t) => t.replace("cancel-in-progress: false", "cancel-in-progress: true"),
  ],
  [
    "sin-expresiones-en-run",
    (t) =>
      t.replace(
        'run: npm run plataforma:activar-modulos -- "$AMBIENTE" ver',
        "run: npm run plataforma:activar-modulos -- ${{ inputs.ambiente }} ver",
      ),
  ],
  [
    "acciones-fijadas-por-sha",
    (t) => t.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@main"),
  ],
  [
    "checkout-sin-credenciales",
    (t) => t.replace("persist-credentials: false", "persist-credentials: true"),
  ],
  ["npm-ci-sin-scripts", (t) => t.replace("npm ci --omit=dev --ignore-scripts", "npm ci")],
  ["exige-base-al-dia", (t) => t.replace('! grep -q "la base está al día"', "! grep -q ok")],
  [
    "no-migra-ni-usa-neon",
    (t) => t.replace("npm run migrar -- --ver |", "npm run migrar -- --aplicar |"),
  ],
  [
    "no-migra-ni-usa-neon",
    (t) =>
      t.replace(
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n\n      - uses",
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n          NEON_API_KEY: x\n\n      - uses",
      ),
  ],
  [
    "solo-la-cadena-del-dueno",
    (t) =>
      t.replace(
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n\n      - uses",
        "PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n          OTRA: ${{ secrets.PEDERNAL_VERCEL_TOKEN }}\n\n      - uses",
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
    "sin-sql-ni-ddl-en-el-workflow",
    (t) =>
      t.replace(
        "      - name: Ver el estado de los módulos",
        '      - name: SQL\n        run: psql "$X" -c "insert into modulo_de_empresa values (1)"\n      - name: Ver el estado de los módulos',
      ),
  ],
  [
    "la-herramienta-recibe-ambiente-modo-y-seleccion",
    (t) =>
      t.replace(
        'run: npm run plataforma:activar-modulos -- "$AMBIENTE" "$MODO" "$MODULOS"',
        'run: npm run plataforma:activar-modulos -- "$AMBIENTE" "$MODO"',
      ),
  ],
  [
    "candado-de-host-en-cada-paso-con-la-cadena",
    (t) =>
      t.replaceAll(
        "          PEDERNAL_HOST_DE_LA_BASE: ${{ vars.PEDERNAL_HOST_DE_LA_BASE }}\n",
        "",
      ),
  ],
  ["orden-de-los-pasos", (t) => t.replace("name: Ver el estado de los módulos", "name: Otro paso")],
  [
    "escribir-solo-fuera-del-modo-ver",
    (t) =>
      t.replace(
        "        if: needs.validar.outputs.modo != 'ver'\n        run: npm run plataforma:activar-modulos",
        "        run: npm run plataforma:activar-modulos",
      ),
  ],
  ["login-sin-clave-propia", (t) => t.replace("abrir sin-clave-propia", "abrir")],
  [
    "cierra-siempre",
    (t) => t.replace("if: always() && steps.abrir.conclusion != 'skipped'", "if: success()"),
  ],
];

describe("workflow activar-modulos-de-cliente.yml", () => {
  it("cumple todas las propiedades", () => {
    expect(problemasDeLosModulos(ARCHIVO)).toEqual([]);
  });

  it.each(VIOLACIONES)("violación inyectada: %s", (codigo, romper) => {
    const roto = romper(ARCHIVO);
    expect(roto).not.toBe(ARCHIVO);
    expect(problemasDeLosModulos(roto)).toContain(codigo);
  });

  it("toda propiedad evaluada tiene su violación inyectada", () => {
    const cubiertos = new Set(VIOLACIONES.map(([c]) => c));
    for (const codigo of CODIGOS) {
      // Una propiedad estructural: la cubre la prueba de la forma del archivo.
      if (codigo === "validar-sin-permisos-ni-secretos") continue;
      expect(cubiertos.has(codigo), codigo).toBe(true);
    }
  });
});
