/**
 * El grafo de importaciones del repositorio con la herramienta de la regla de arquitectura (depcruise). Lo comparten el planificador de la mutación (`planificar-mutacion.cjs`), su explicación (`explicar-plan.cjs`)
 * y la regla de alcance (`alcance-de-archivos.cjs`): una sola lectura, una sola definición de qué es una arista.
 */
const { execFileSync } = require("node:child_process");
const path = require("node:path");

/**
 * El grafo de importaciones de `src/`, `apps/` y `test/` tal como lo devuelve la herramienta (con el tipo de cada arista: `type-only`, `dynamic-import`…), el mismo que usan el plan y la regla de alcance
 * (`alcance-de-archivos.cjs`). `apps/` está para que todo archivo de una aplicación sea un nodo conocido (y se vea qué prueba lo importa).
 */
function leerGrafoCrudo(raiz) {
  let salida;
  try {
    salida = execFileSync(
      path.join(raiz, "node_modules/.bin/depcruise"),
      ["src", "apps", "test", "--config", ".dependency-cruiser.cjs", "--output-type", "json"],
      { cwd: raiz, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
  } catch (error) {
    // depcruise sale con código distinto de cero si hay violaciones; el JSON igual está completo.
    if (typeof error.stdout !== "string" || error.stdout === "") throw error;
    salida = error.stdout;
  }
  return JSON.parse(salida).modules;
}

/** De la salida cruda al mapa archivo → archivos que importa (todas las aristas resueltas, también las de solo tipos: lo que ve el plan). */
function dependenciasDelGrafo(modulos) {
  const dependencias = {};
  for (const modulo of modulos) {
    dependencias[modulo.source] = modulo.dependencies
      .filter((d) => !d.couldNotResolve && !d.coreModule)
      .map((d) => d.resolved);
  }
  return dependencias;
}

module.exports = { leerGrafoCrudo, dependenciasDelGrafo };
