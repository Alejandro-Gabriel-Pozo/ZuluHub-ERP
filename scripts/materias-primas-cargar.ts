import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import { ejecutarCargaDeMateriasPrimas } from "./ejecutar-cargar-materias-primas-de-cliente";
import { VARIABLE_DE_LA_CADENA } from "./ejecutar-crear-primer-admin";
import { puertosRealesDeMateriasPrimas } from "./puertos-de-la-carga-de-materias-primas";

/**
 * Carga las materias primas de un cliente: `npm run materias-primas:cargar -- <cliente> <ver|aplicar> scripts/clientes/<codigo>-materias-primas.json`. Lo corre
 * `.github/workflows/cargar-materias-primas-de-cliente.yml`; el detalle está en `ejecutar-cargar-materias-primas-de-cliente.ts`.
 */

// Una falla que se escape no puede volcar la pila (ni el texto crudo de la red) al registro de la corrida.
function fallaInesperada(falla: unknown): void {
  console.error(
    `ERROR inesperado: ${ocultarSecretos(describirFallaDeBase(falla, process.env[VARIABLE_DE_LA_CADENA]), undefined)}. Repetir el flujo es seguro.`,
  );
  process.exit(1);
}
process.on("uncaughtException", fallaInesperada);
process.on("unhandledRejection", fallaInesperada);

process.exitCode = await ejecutarCargaDeMateriasPrimas({
  argumentos: process.argv.slice(2),
  entorno: process.env,
  leerArchivo: (ruta) => readFileSync(join(import.meta.dirname, "..", ruta), "utf8"),
  puertos: puertosRealesDeMateriasPrimas((detalle) => console.error(`Entorno: ${detalle}`)),
  info: (linea) => console.log(linea),
  error: (linea) => console.error(linea),
  comando: (linea) => console.log(linea),
});

// Red de seguridad: si algún socket quedara abierto, el proceso termina igual.
setTimeout(() => process.exit(process.exitCode ?? 1), 10_000).unref();
