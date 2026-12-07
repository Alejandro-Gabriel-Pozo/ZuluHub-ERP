/**
 * ¿Es `archivo` un archivo de DATOS cuyo lector está declarado en `lecturas-de-datos.json` (formato de `lecturas-de-apps.json`: prueba → patrones)?
 * Un archivo así deja de ser «lo que el grafo no explica»: el planificador de la mutación solo corre los grupos de las pruebas que lo leen (medido).
 * Vive aparte para que la lea el planificador (`planificar-mutacion.cjs`), el guardián (`leerArchivosDelGuardian`) y el verificador de la medición sin que ninguno importe a otro.
 */
const path = require("node:path");

/**
 * @param {string} archivo ruta relativa con `/`
 * @param {Readonly<Record<string, readonly string[]>>} lecturas prueba → patrones de los datos que lee
 */
function esDatoDeclarado(archivo, lecturas) {
  return Object.values(lecturas).some((patrones) =>
    patrones.some((patron) => path.posix.matchesGlob(archivo, patron)),
  );
}

module.exports = { esDatoDeclarado };
