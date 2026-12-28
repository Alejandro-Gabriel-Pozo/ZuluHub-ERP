/**
 * Comando de los conteos sobre la copia restaurada (`npm run contar-en-copia`, lo usa `probar-restauracion-de-cliente.yml`; DEC-CI-016). Las consultas son los `.sql` de
 * `arquitectura/operaciones/conteos-de-copia/`. Solo contra el Postgres descartable de la máquina.
 */
import { join } from "node:path";
import { contarEnLaCopia } from "../src/adaptadores/postgres/conteo-de-copia.ts";
import { ErrorDeEnsayo, exigirDescartable } from "./ensayo-de-migraciones.ts";

const superusuario = process.env["PEDERNAL_ENSAYO_SUPERUSUARIO"] ?? "";
const carpeta = join(import.meta.dirname, "..", "arquitectura", "operaciones", "conteos-de-copia");

try {
  exigirDescartable(superusuario);
  const resultado = await contarEnLaCopia(superusuario, carpeta);
  console.log(resultado.lineas.join("\n"));
  process.exitCode = resultado.ok ? 0 : 1;
} catch (falla) {
  console.log(
    falla instanceof ErrorDeEnsayo
      ? `CONTEO: FALLA. ${falla.message}.`
      : "CONTEO: FALLA por un error inesperado (no se imprime: puede traer datos).",
  );
  process.exitCode = 1;
}
