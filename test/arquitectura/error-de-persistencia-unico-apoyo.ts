/**
 * Analizador de «el guard de `ErrorDePersistencia` vive una vez» (CLAUDE.md «Una regla, un lugar»). La dueña es
 * `esErrorDePersistencia` de `src/puertos/transacciones.ts`. Una copia local es: (a) una función o flecha que declara
 * `error is ErrorDePersistencia`, o (b) el predicado `typeof x === "object" && x !== null && "tipo" in x` escrito a mano
 * (con cualquier identificador o `a.b`, en una o varias líneas). Lo que NO ve: las variantes sin el chequeo de `null`
 * (`typeof x === "object" && "tipo" in x`), que son otra forma y quedan como hallazgo aparte.
 */
export const RUTA_DE_LA_DUENA_DEL_GUARD = "src/puertos/transacciones.ts";

const GUARD_DECLARADO = /\bis\s+ErrorDePersistencia\b/;
const PREDICADO_A_MANO =
  /typeof\s+([\w.]+)\s*===\s*"object"\s*&&\s*\1\s*!==\s*null\s*&&\s*"tipo"\s+in\s+\1\b/;

/** Archivos de código de `src/` y `apps/` (no pruebas) que escriben su propia copia del guard. */
export function copiasDelGuard(archivos: ReadonlyMap<string, string>): string[] {
  const problemas: string[] = [];
  for (const [ruta, texto] of archivos) {
    if (ruta === RUTA_DE_LA_DUENA_DEL_GUARD) continue;
    if (/\.test\.tsx?$/.test(ruta)) continue;
    if (GUARD_DECLARADO.test(texto) || PREDICADO_A_MANO.test(texto)) {
      problemas.push(
        `${ruta}: escribe su propia copia del guard de ErrorDePersistencia; importá esErrorDePersistencia de ${RUTA_DE_LA_DUENA_DEL_GUARD}`,
      );
    }
  }
  return problemas.sort();
}
