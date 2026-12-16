/**
 * Las aristas de importación que NO existen al ejecutar: `import type` y `export type` puros. Se borran al compilar (esbuild y tsc las quitan), así que no pueden cambiar el resultado de una prueba de vitest (la verificación de
 * tipos es otro trabajo: `npm run typecheck`). Una `import { type X }` en línea NO cuenta como borrada: con `verbatimModuleSyntax` queda como un `import "x"` real y carga el módulo, aunque la herramienta de importaciones la
 * marque `type-only` (186 aristas en el repositorio al 15/12/2026).
 *
 * Previene: dos reglas con dos clasificadores. El presupuesto de alcance (`alcance-de-archivos.cjs`), el plan de mutación (`planificar-mutacion.cjs`, activo desde el 16/12/2026: DEC-CI-005) y el informe (`informe-de-seleccion.cjs`) usan ESTE: una regla, un lugar. Ante la duda (el archivo no se lee o no se
 * puede analizar, o la sentencia no se encuentra) la arista cuenta como real: solo se quita lo que se sabe borrado. Chequeo: `test/arquitectura/aristas-de-tipo.test.ts` (una violación inyectada por caso).
 */
const ts = require("typescript");
const { parsear } = require("./analizar-exports.cjs");

/** ¿La sentencia es un `import type` o un `export type` entero? */
const esDeTipoPuro = (sentencia) =>
  (ts.isImportDeclaration(sentencia) && sentencia.importClause?.isTypeOnly === true) ||
  (ts.isExportDeclaration(sentencia) && sentencia.isTypeOnly);

/**
 * Para cada archivo, a qué archivos apunta SOLO con sentencias de tipo puro.
 *
 * @param {readonly { source: string, dependencies: readonly { resolved: string, module: string, dependencyTypes: readonly string[], dynamic?: boolean, couldNotResolve?: boolean, coreModule?: boolean }[] }[]} modulos
 * @param {(archivo: string) => string | null} leerTexto
 * @returns {Map<string, Set<string>>}
 */
function aristasDeTipoPuro(modulos, leerTexto) {
  const borradas = new Map();
  for (const modulo of modulos) {
    const candidatas = modulo.dependencies.filter(
      (d) => !d.couldNotResolve && !d.coreModule && d.dependencyTypes.includes("type-only"),
    );
    if (candidatas.length === 0) continue;
    const texto = leerTexto(modulo.source);
    const fuente = texto === null ? null : parsear(texto, modulo.source);
    if (fuente === null) continue;
    for (const destino of new Set(candidatas.map((d) => d.resolved))) {
      const propias = modulo.dependencies.filter((d) => d.resolved === destino);
      const sentencias = fuente.statements.filter(
        (s) =>
          (ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) &&
          s.moduleSpecifier !== undefined &&
          propias.some((d) => d.module === s.moduleSpecifier.text),
      );
      const esBorrada =
        sentencias.length > 0 &&
        sentencias.every(esDeTipoPuro) &&
        propias.every((d) => d.dependencyTypes.includes("type-only") && d.dynamic !== true);
      if (!esBorrada) continue;
      if (!borradas.has(modulo.source)) borradas.set(modulo.source, new Set());
      borradas.get(modulo.source).add(destino);
    }
  }
  return borradas;
}

/**
 * El mapa archivo → archivos que importa AL EJECUTAR: sin las aristas de tipo puro (`aristas-de-tipo.cjs`).
 *
 * @param {readonly { source: string, dependencies: readonly { resolved: string, module: string, dependencyTypes: readonly string[], dynamic?: boolean, couldNotResolve?: boolean, coreModule?: boolean }[] }[]} modulos
 * @param {(archivo: string) => string | null} leerTexto el texto de cada archivo (para distinguir `import type` de `import { type A }`)
 * @returns {Record<string, string[]>}
 */
function dependenciasEnEjecucion(modulos, leerTexto) {
  const borradas = aristasDeTipoPuro(modulos, leerTexto);
  const salida = {};
  for (const modulo of modulos) {
    const destinos = modulo.dependencies
      .filter((d) => !d.couldNotResolve && !d.coreModule)
      .map((d) => d.resolved)
      .filter((destino) => borradas.get(modulo.source)?.has(destino) !== true);
    salida[modulo.source] = [...new Set(destinos)];
  }
  return salida;
}

module.exports = { aristasDeTipoPuro, dependenciasEnEjecucion };
