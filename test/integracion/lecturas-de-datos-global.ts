import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Al terminar la corrida de Node, si el trazador de lecturas estuvo activo (`TRAZA_SALIDA`, solo en el job `pruebas` del CI y a pedido), verifica que ninguna prueba haya abierto un archivo de datos que
 * `arquitectura/lecturas-de-datos.json` no declara, y falla la corrida si lo hizo. Sin `TRAZA_SALIDA` no hace nada (la mutación y la corrida local lo ignoran).
 * Previene: que el planificador de la mutación saltee un grupo porque una prueba leía un dato que el mapa no conoce (ver `arquitectura/verificar-lecturas-de-datos.cjs`).
 * Va como arranque global y no como un paso aparte del job porque `gate-rapido-coincide.test.ts` exige que el job `pruebas` termine en `npm test`.
 */
export default function setup(): () => void {
  return () => {
    const traza = process.env["TRAZA_SALIDA"];
    if (traza === undefined || traza === "" || !existsSync(traza)) return;
    try {
      execFileSync(
        process.execPath,
        [join(import.meta.dirname, "../../arquitectura/verificar-lecturas-de-datos.cjs"), traza],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
    } catch (error) {
      const salida = error as { stderr?: string };
      throw new Error(salida.stderr ?? String(error), { cause: error });
    }
  };
}
