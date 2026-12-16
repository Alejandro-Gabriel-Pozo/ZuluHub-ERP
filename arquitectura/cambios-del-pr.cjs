/**
 * Lo que el planificador de la mutación lee de git en un pull request: los archivos que cambió respecto de su base (el commit de merge que deja Actions tiene la base como primer padre), los que borró y las dos
 * versiones de `ci.yml`. Vive aparte para que `planificar-mutacion.cjs` no crezca (tope de líneas del guardián); el código es el mismo de antes.
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { ARCHIVO_DE_CI } = require("./perfil-del-ci.cjs");

/** Archivos que cambió el PR respecto de su base: el commit de merge que deja Actions tiene la base como primer padre. */
function leerCambios(raiz) {
  const salida = execFileSync("git", ["diff", "--name-only", "--no-renames", "HEAD^1", "HEAD"], {
    cwd: raiz,
    encoding: "utf8",
  });
  return salida.split("\n").filter((linea) => linea !== "");
}

/** Archivos que el PR borró respecto de su base (el mismo diff que `leerCambios`, solo las bajas). */
function leerBorrados(raiz) {
  const salida = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "--diff-filter=D", "HEAD^1", "HEAD"],
    { cwd: raiz, encoding: "utf8" },
  );
  return salida.split("\n").filter((linea) => linea !== "");
}

/**
 * Las dos versiones de `ci.yml` que compara el plan: la de la base del PR (primer padre del commit de merge) y la
 * del árbol. `null` si no se puede leer una (por ejemplo, el archivo no existía en la base): quien decide lo
 * trata como un cambio que puede afectar.
 */
function leerCi(raiz) {
  const leer = (obtener) => {
    try {
      return obtener();
    } catch {
      return null;
    }
  };
  return {
    antes: leer(() =>
      execFileSync("git", ["show", `HEAD^1:${ARCHIVO_DE_CI}`], {
        cwd: raiz,
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      }),
    ),
    despues: leer(() => fs.readFileSync(path.join(raiz, ARCHIVO_DE_CI), "utf8")),
  };
}

/** El texto de un archivo en la base del PR (primer padre del commit de merge) o `null` si no existía allí. */
function leerBase(raiz, archivo) {
  try {
    return execFileSync("git", ["show", `HEAD^1:${archivo}`], {
      cwd: raiz,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

/** El texto de un archivo del árbol, o `null` si no está. */
function leerTexto(raiz, archivo) {
  try {
    return fs.readFileSync(path.join(raiz, archivo), "utf8");
  } catch {
    return null;
  }
}

module.exports = { leerCambios, leerBorrados, leerCi, leerBase, leerTexto };
