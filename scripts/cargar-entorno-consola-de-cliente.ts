import { ejecutarCargaDeLaConsolaDeCliente } from "./ejecutar-cargar-entorno-consola-de-cliente";

/**
 * Deja la consola de plataforma dedicada de un cliente con sus variables: `npm run consola:cargar-entorno-de-cliente`. Lo corre el workflow
 * `cargar-entorno-consola-de-cliente.yml`; el detalle está en `ejecutar-cargar-entorno-consola-de-cliente.ts`.
 */
const PLAZO_EN_MS = 15_000;
const TOPE_DEL_CUERPO_EN_BYTES = 65_536;

// Una falla que se escape no puede volcar la pila ni su mensaje al registro: solo el tipo.
function fallaInesperada(falla: unknown): void {
  console.error(`ERROR inesperado (${falla instanceof Error ? falla.name : "falla"}).`);
  process.exit(1);
}
process.on("uncaughtException", fallaInesperada);
process.on("unhandledRejection", fallaInesperada);

process.exitCode = await ejecutarCargaDeLaConsolaDeCliente({
  entorno: process.env,
  info: (linea) => console.log(linea),
  error: (linea) => console.error(linea),
  comando: (linea) => console.log(linea),
  pedir: async (url, encabezados = {}) => {
    const respuesta = await fetch(url, {
      method: "GET",
      redirect: "manual",
      headers: { "user-agent": "pedernal-consola-de-cliente", ...encabezados },
      signal: AbortSignal.timeout(PLAZO_EN_MS),
    });
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    return {
      estado: respuesta.status,
      cuerpo: new TextDecoder().decode(bytes.subarray(0, TOPE_DEL_CUERPO_EN_BYTES)),
    };
  },
});

// Red de seguridad: si algún socket quedara abierto, el proceso termina igual.
setTimeout(() => process.exit(process.exitCode ?? 1), 10_000).unref();
