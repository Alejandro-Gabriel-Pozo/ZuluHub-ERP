/**
 * Compara lo que las pruebas LEYERON (la traza de `trazar-lecturas.cjs`) con lo que `lecturas-de-datos.json` declara, y escribe ese mapa desde la medición.
 *
 *     node arquitectura/verificar-lecturas-de-datos.cjs <traza> [<traza>…]            falla (código 1) si una prueba leyó un dato vigilado que no tiene declarado
 *     node arquitectura/verificar-lecturas-de-datos.cjs --escribir <traza> [<traza>…] reescribe `lecturas-de-datos.json` con lo medido (corrida COMPLETA de la suite de Node)
 *
 * Previene: que el planificador de la mutación saltee un grupo porque una prueba leía un archivo de datos que nadie declaró (el grafo de importaciones no ve esa lectura): sin este
 * chequeo el mapa sería lo que alguien recordó. Corre en cada pull request dentro de los fragmentos del job `pruebas` (cada fragmento verifica sus pruebas: el chequeo por prueba no necesita la suite entera)
 * y la nocturna corre todo igual. Datos vigilados: los de `ES_DATO_VIGILADO`; el código y los contratos del guardián (`arquitectura/contratos/`, `*.cjs`) y `ci.yml` NO son datos: siguen siendo «lo que el grafo no explica».
 * Chequeo que falla si se quita: `test/arquitectura/lecturas-de-datos.test.ts` (violación inyectada: una lectura no declarada falla; una declarada pasa; un dato sin declarar sigue corriendo todo).
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { esDatoDeclarado } = require("./datos-declarados.cjs");
const { ARCHIVO_DE_LOS_NIVELES, CARPETA_DE_LOS_GRUPOS } = require("./grupos-de-mutacion.cjs");

const ARCHIVO_DEL_MAPA = path.join(__dirname, "lecturas-de-datos.json");

/**
 * Lo que DEFINE o califica la mutación (los grupos, sus niveles y umbrales, las rutas sensibles): un cambio ahí cambia qué se muta o cuándo falla un grupo sin tocar código, y un grupo nuevo o
 * movido tiene que correr entero. No es «dato de lectores»: sigue corriendo todos los grupos (fail-closed).
 */
const CONFIGURACION_DE_LA_MUTACION = new Set([
  ARCHIVO_DE_LOS_NIVELES,
  "arquitectura/rutas-sensibles-de-mutacion.json",
  "arquitectura/mutate-sin-mutar.json",
]);

/** Archivos de datos que el mapa puede declarar: JSON de `arquitectura/` (menos los contratos del guardián, los grupos y la configuración de la mutación y los informes que genera), catálogos congelados y workflows distintos de `ci.yml`. */
const ES_DATO_VIGILADO = (archivo) =>
  (/^arquitectura\/.+\.json$/.test(archivo) &&
    !archivo.startsWith("arquitectura/contratos/") &&
    !archivo.startsWith(`${CARPETA_DE_LOS_GRUPOS}/`) &&
    !CONFIGURACION_DE_LA_MUTACION.has(archivo) &&
    !archivo.endsWith("/informe.json")) ||
  /^src\/capacidades\/(?:vocabulario|modulos)\/congelado\/[^/]+\.json$/.test(archivo) ||
  /^\.github\/workflows\/(?!ci\.yml$)[^/]+\.yml$/.test(archivo);

/** Cómo se lee el CONTENIDO de un archivo (listar un directorio no cuenta: los nombres de los archivos los ve el grafo o el planificador). */
const LEEN_CONTENIDO = new Set([
  "readFileSync",
  "openSync",
  "readFile",
  "open",
  "createReadStream",
]);

/**
 * @param {string} texto contenido de una traza (`prueba<TAB>archivo<TAB>cómo`)
 * @returns {Map<string, Set<string>>} prueba → datos vigilados que leyó
 */
function lecturasMedidas(texto) {
  const medidas = new Map();
  for (const linea of texto.split("\n")) {
    const [prueba, archivo, como] = linea.split("\t");
    if (prueba === undefined || archivo === undefined || como === undefined) continue;
    if (prueba === "?" || !LEEN_CONTENIDO.has(como) || !ES_DATO_VIGILADO(archivo)) continue;
    if (!medidas.has(prueba)) medidas.set(prueba, new Set());
    medidas.get(prueba).add(archivo);
  }
  return medidas;
}

/**
 * Las lecturas medidas que el mapa no declara.
 *
 * @param {Map<string, Set<string>>} medidas
 * @param {Readonly<Record<string, readonly string[]>>} declaradas prueba → patrones
 * @returns {string[]} `prueba lee archivo`
 */
function noDeclaradas(medidas, declaradas) {
  const faltas = [];
  for (const [prueba, archivos] of medidas) {
    for (const archivo of [...archivos].sort()) {
      const propias = { [prueba]: declaradas[prueba] ?? [] };
      if (!esDatoDeclarado(archivo, propias)) faltas.push(`${prueba} lee ${archivo}`);
    }
  }
  return faltas;
}

/**
 * El mapa desde lo medido: por prueba, los archivos que leyó. Si leyó TODOS los datos vigilados de una carpeta (y son más de uno) se declara la carpeta (`carpeta/*.json`): un archivo nuevo
 * en esa carpeta queda cubierto, igual que hoy lo cubre el hecho de que esa prueba recorre la carpeta.
 *
 * @param {Map<string, Set<string>>} medidas
 * @param {(patron: string) => string[]} existentes archivos que hay hoy para un patrón
 */
function mapaDesde(medidas, existentes) {
  const mapa = {};
  for (const prueba of [...medidas.keys()].sort()) {
    const leidos = medidas.get(prueba);
    const porCarpeta = new Map();
    for (const archivo of leidos) {
      const carpeta = path.posix.dirname(archivo);
      const extension = path.posix.extname(archivo);
      const clave = `${carpeta}/*${extension}`;
      porCarpeta.set(clave, [...(porCarpeta.get(clave) ?? []), archivo]);
    }
    const patrones = [];
    for (const [clave, archivos] of porCarpeta) {
      // Se declara la carpeta solo si TODO lo que el patrón alcanza es un dato vigilado que la prueba leyó: un patrón no puede «explicar» un archivo que no es dato (la configuración de la mutación).
      const hoy = existentes(clave);
      const completa =
        archivos.length > 1 &&
        hoy.length > 0 &&
        hoy.every((a) => ES_DATO_VIGILADO(a) && leidos.has(a));
      patrones.push(...(completa ? [clave] : archivos));
    }
    mapa[prueba] = patrones.sort();
  }
  return mapa;
}

/**
 * Quita de lo medido todo archivo que git no versiona: uno generado o ignorado (p. ej. `arquitectura/grafo/grafo.json`) no puede cambiar en un pull request y en el CI ni existe.
 * @param {Map<string, Set<string>>} medidas se modifica
 * @param {string} raiz
 * @returns {Set<string>} los archivos versionados
 */
function soloVersionados(medidas, raiz) {
  const versionados = new Set(
    execFileSync("git", ["ls-files"], {
      cwd: raiz,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }).split("\n"),
  );
  for (const [prueba, archivos] of medidas) {
    for (const archivo of [...archivos]) if (!versionados.has(archivo)) archivos.delete(archivo);
    if (archivos.size === 0) medidas.delete(prueba);
  }
  return versionados;
}

function principal(argumentos) {
  const escribir = argumentos.includes("--escribir");
  const trazas = argumentos.filter((a) => !a.startsWith("--"));
  if (trazas.length === 0) {
    process.stderr.write("Uso: verificar-lecturas-de-datos.cjs [--escribir] <traza>…\n");
    return 2;
  }
  const medidas = new Map();
  for (const traza of trazas) {
    for (const [prueba, archivos] of lecturasMedidas(fs.readFileSync(traza, "utf8"))) {
      if (!medidas.has(prueba)) medidas.set(prueba, new Set());
      for (const archivo of archivos) medidas.get(prueba).add(archivo);
    }
  }
  const raiz = path.resolve(__dirname, "..");
  const versionados = soloVersionados(medidas, raiz);
  if (escribir) {
    const mapa = mapaDesde(medidas, (patron) =>
      fs
        .globSync(patron, { cwd: raiz })
        .map((a) => a.split(path.sep).join("/"))
        .filter((a) => versionados.has(a)),
    );
    fs.writeFileSync(ARCHIVO_DEL_MAPA, `${JSON.stringify(mapa, null, 2)}\n`);
    process.stdout.write(
      `Escrito ${path.relative(raiz, ARCHIVO_DEL_MAPA)}: ${Object.keys(mapa).length} pruebas.\n`,
    );
    return 0;
  }
  const declaradas = JSON.parse(fs.readFileSync(ARCHIVO_DEL_MAPA, "utf8"));
  const faltas = noDeclaradas(medidas, declaradas);
  if (faltas.length > 0) {
    process.stderr.write(
      [
        "Una prueba leyó un archivo de datos que `arquitectura/lecturas-de-datos.json` no declara:",
        ...faltas.slice(0, 40).map((f) => `  - ${f}`),
        faltas.length > 40 ? `  … y ${faltas.length - 40} más` : "",
        'Regeneralo con la suite de Node entera: NODE_OPTIONS="--require ./arquitectura/trazar-lecturas.cjs" TRAZA_SALIDA=/tmp/traza.tsv PEDERNAL_SIN_INTEGRACION=1 npx vitest run --project node && node arquitectura/verificar-lecturas-de-datos.cjs --escribir /tmp/traza.tsv',
      ]
        .filter((l) => l !== "")
        .join("\n") + "\n",
    );
    return 1;
  }
  process.stdout.write(
    `Lecturas de datos: ${[...medidas.values()].reduce((s, a) => s + a.size, 0)} lecturas de ${medidas.size} pruebas, todas declaradas.\n`,
  );
  return 0;
}

module.exports = { ES_DATO_VIGILADO, lecturasMedidas, noDeclaradas, mapaDesde, ARCHIVO_DEL_MAPA };

if (require.main === module) process.exit(principal(process.argv.slice(2)));
