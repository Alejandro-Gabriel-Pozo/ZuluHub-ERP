import { readFileSync } from "node:fs";
import { expect, vi } from "vitest";

/**
 * Topes de tiempo de las pruebas (se cargan antes de cada archivo, ver `vitest.config.ts`).
 *
 * Qué previene: con la máquina cargada (CI compartido, varios agentes) hay pruebas que tardan más que los 5 s (casos) y 10 s (ganchos) por defecto de vitest
 * y fallan sin ningún defecto del sistema. Dos familias:
 *  - las de integración: crear una base aparte, migrarla o encadenar carreras con reintentos (visto en `identidad-concurrencia`, `concurrencia`, `catalogo`, `autorizacion`,
 *    `plataforma-auditoria-idempotencia`);
 *  - las que RECORREN ARCHIVOS (`test/arquitectura/**` y cualquier prueba que lista el repositorio o lanza un proceso: `globSync`, `readdirSync`, `execFileSync`…): su duración
 *    depende del disco y de la cola de la máquina (visto el 01/12/2026: `menu-por-areas > ningún archivo de apps/web la nombra` con 5.054 y 5.307 ms contra el tope de 5.000 hizo
 *    fallar el CI de `main` y dos veces `compat-con-main`, requerido para mergear; la misma clase que `pruebas-sin-azar`).
 * Un colgado real (una transacción que no termina, un bloqueo que no se libera, un recorrido que no termina) sigue haciendo fallar la prueba, solo que a los 60 s. Las pruebas
 * unitarias que no recorren nada conservan sus topes cortos. Un archivo que necesite más lo sube con su propio `vi.setConfig`. La decisión es esta función y la prueba que
 * recorre todo el repositorio y comprueba que ninguna prueba que recorre archivos queda con el tope por defecto es `test/arquitectura/topes-de-tiempo.test.ts`.
 */
export const TOPE_DE_PRUEBAS_LARGAS_MS = 60_000;

/** Lo que hace que una prueba dependa del disco: listar o buscar archivos, o lanzar un proceso. */
const RECORRE_ARCHIVOS =
  /\b(?:globSync|readdirSync|readdir|opendirSync|execFileSync|execSync|spawnSync|depcruise)\b/;

/**
 * @param ruta ruta del archivo de la prueba (con `/`)
 * @param texto el código de la prueba
 * @returns el tope en ms, o `undefined` si conserva el de vitest
 */
export function topeDeLaPrueba(ruta: string, texto: string): number | undefined {
  if (ruta.includes("/test/integracion/") || ruta.includes("/test/arquitectura/")) {
    return TOPE_DE_PRUEBAS_LARGAS_MS;
  }
  return RECORRE_ARCHIVOS.test(texto) ? TOPE_DE_PRUEBAS_LARGAS_MS : undefined;
}

const ruta = expect.getState().testPath;
if (ruta !== undefined) {
  let texto = "";
  try {
    texto = readFileSync(ruta, "utf8");
  } catch {
    // Sin poder leer la prueba rige solo la regla por carpeta.
  }
  const tope = topeDeLaPrueba(ruta, texto);
  if (tope !== undefined) vi.setConfig({ testTimeout: tope, hookTimeout: tope });
}
