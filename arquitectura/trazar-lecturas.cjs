/**
 * Trazador de lecturas de archivos de las pruebas: se carga con `NODE_OPTIONS=--require arquitectura/trazar-lecturas.cjs` y anota una línea
 * `prueba<TAB>archivo<TAB>cómo` cada vez que una prueba (o un proceso que ella lanza) abre, lee o lista un archivo del repositorio.
 *
 *     TRAZA_SALIDA=<archivo> NODE_OPTIONS="--require ./arquitectura/trazar-lecturas.cjs" npx vitest run --project node
 *     node arquitectura/verificar-lecturas-de-datos.cjs <archivo>
 *
 * Previene: que el mapa de «qué prueba lee qué archivo de datos» (`lecturas-de-datos.json`, con el que el planificador de la mutación decide qué grupos
 * corren cuando cambia un dato) salga de la memoria de alguien: lo comprueba la medición (`verificar-lecturas-de-datos.cjs`). Sin `TRAZA_SALIDA` no hace NADA
 * (se puede dejar cargado). Atribuye cada lectura a la prueba en curso (`__vitest_worker__.filepath`) y deja esa prueba en `TRAZA_PRUEBA`, que heredan los procesos que
 * ella lanza (el guardián corre como proceso aparte, sobre una copia temporal del árbol: sus lecturas se anotan con la ruta que tendrían en el repositorio).
 * No cuenta `stat`, `exists`, `access` ni la copia de un archivo: no leen su contenido (el que lo lee después aparece por su cuenta).
 * Chequeo: `test/arquitectura/lecturas-de-datos.test.ts` (corre el trazador de verdad sobre una prueba chica).
 */
const { Buffer } = require("node:buffer");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { URL } = require("node:url");

const salida = process.env["TRAZA_SALIDA"];
if (salida !== undefined && salida !== "") {
  const raiz = `${path.resolve(process.env["TRAZA_RAIZ"] ?? process.cwd())}/`;
  const agregar = fs.appendFileSync.bind(fs);
  const temporal = `${path.resolve(os.tmpdir())}/`;
  // Lo que un árbol temporal puede traer del repositorio (el guardián trabaja sobre una copia de esto).
  const DEL_REPO =
    /\/((?:arquitectura|src\/capacidades|\.github\/workflows)\/[^\0]*|package(?:-lock)?\.json|knip\.json)$/;
  let ultima = "";

  const rutaDelRepo = (valor) => {
    if (typeof valor !== "string" && !(valor instanceof URL) && !Buffer.isBuffer(valor))
      return null;
    const dada = valor instanceof URL ? valor.pathname : String(valor);
    const abs = path.isAbsolute(dada) ? dada : path.resolve(process.cwd(), dada);
    if (abs.includes("/node_modules/") || abs.includes("/.git/") || abs.includes("/.stryker"))
      return null;
    if (abs.startsWith(raiz)) return abs.slice(raiz.length);
    if (abs.startsWith("/tmp/") || abs.startsWith(temporal) || abs.includes("/_temp/")) {
      const parte = DEL_REPO.exec(abs);
      return parte === null ? null : parte[1];
    }
    return null;
  };

  const anotar = (valor, como) => {
    try {
      const relativa = rutaDelRepo(valor);
      if (relativa === null) return;
      const trabajador = globalThis.__vitest_worker__;
      const prueba =
        trabajador?.filepath !== undefined
          ? String(trabajador.filepath).replace(raiz, "")
          : (process.env["TRAZA_PRUEBA"] ?? "?");
      if (trabajador?.filepath !== undefined) process.env["TRAZA_PRUEBA"] = prueba;
      const linea = `${prueba}\t${relativa}\t${como}\n`;
      if (linea === ultima) return;
      ultima = linea;
      agregar(salida, linea);
    } catch {
      // Anotar nunca rompe la prueba.
    }
  };

  const LEEN = [
    "readFileSync",
    "openSync",
    "readdirSync",
    "opendirSync",
    "readFile",
    "open",
    "readdir",
    "opendir",
    "createReadStream",
  ];
  for (const nombre of LEEN) {
    const original = fs[nombre];
    if (typeof original !== "function") continue;
    fs[nombre] = function (...argumentos) {
      anotar(argumentos[0], nombre);
      return original.apply(this, argumentos);
    };
  }
  for (const nombre of ["readFile", "open", "readdir", "opendir"]) {
    const original = fs.promises[nombre];
    if (typeof original !== "function") continue;
    fs.promises[nombre] = function (...argumentos) {
      anotar(argumentos[0], nombre);
      return original.apply(this, argumentos);
    };
  }
  require("node:module").syncBuiltinESMExports();
}
