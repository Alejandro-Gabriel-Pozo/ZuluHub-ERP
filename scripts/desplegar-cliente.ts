import { appendFileSync, readFileSync } from "node:fs";
import {
  comprobarUltimoDespliegue,
  datosDelDespliegue,
  verificarEnElDominio,
} from "./ejecutar-despliegue-de-cliente";

/**
 * `npm run desplegar-cliente -- datos <ambiente>`, `-- verificar <ambiente>` y `-- comprobar <ambiente> <dirección>`: lo corre `desplegar-cliente.yml`; ver `ejecutar-despliegue-de-cliente.ts`.
 */
const PLAZO_EN_MS = 15_000;
const TOPE_DEL_CUERPO_EN_BYTES = 65_536;

const pedir = async (url: string, encabezados: Readonly<Record<string, string>> = {}) => {
  const respuesta = await fetch(url, {
    method: "GET",
    redirect: "manual",
    headers: { "user-agent": "pedernal-despliegue", ...encabezados },
    signal: AbortSignal.timeout(PLAZO_EN_MS),
  });
  const bytes = new Uint8Array(await respuesta.arrayBuffer());
  return {
    estado: respuesta.status,
    cuerpo: new TextDecoder().decode(bytes.subarray(0, TOPE_DEL_CUERPO_EN_BYTES)),
  };
};
const info = (linea: string) => console.log(linea);
// `SUPERFICIE` (web o consola) la pasa `desplegar-cliente.yml`; sin ella es la web, que es lo único que despliega la reemisión (`reemitir-invitacion-de-cliente.yml`).
// Un valor que no es de la lista falla cerrado en cada función.
const superficie = process.env["SUPERFICIE"] ?? "web";
const error = (linea: string) => console.error(linea);

if (process.argv[2] === "datos") {
  const archivo = process.env["GITHUB_ENV"];
  if (archivo === undefined || archivo === "") {
    error("ERROR: solo corre dentro de GitHub Actions (falta GITHUB_ENV). No se hizo nada.");
    process.exitCode = 2;
  } else {
    process.exitCode = await datosDelDespliegue({
      ambiente: process.argv[3],
      superficie,
      entorno: process.env,
      pedir,
      entregar: (linea) => appendFileSync(archivo, `${linea}\n`),
      info,
      error,
    });
  }
} else if (process.argv[2] === "verificar") {
  process.exitCode = await verificarEnElDominio({
    ambiente: process.argv[3],
    superficie,
    leerDatosDelCliente: (codigo) =>
      JSON.parse(readFileSync(`scripts/clientes/${codigo}.json`, "utf8")) as unknown,
    pedir,
    esperar: (ms) => new Promise<void>((listo) => setTimeout(listo, ms)),
    info,
    error,
  });
} else if (process.argv[2] === "comprobar") {
  process.exitCode = await comprobarUltimoDespliegue({
    ambiente: process.argv[3],
    superficie,
    direccion: process.argv[4],
    entorno: process.env,
    pedir,
    info,
    error,
  });
} else {
  error(
    "Uso: npm run desplegar-cliente -- datos <ambiente> | verificar <ambiente> | comprobar <ambiente> <dirección>",
  );
  process.exitCode = 2;
}
setTimeout(() => process.exit(process.exitCode ?? 1), 10_000).unref();
