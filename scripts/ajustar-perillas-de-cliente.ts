import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import { leerEstadoDePerillas } from "../src/adaptadores/postgres/estado-de-perillas";
import { armarPlataforma } from "../src/composicion/plataforma";
import { PEDERNAL_DB_PLATAFORMA } from "../src/composicion/entorno-de-plataforma";
import { ajustarPerillasDeCliente } from "./ejecutar-ajustar-perillas-de-cliente";
import { armarCasosDeLaLista } from "./ejecutar-caso-desde-archivo";
import { ejecutorDeCasos } from "./ejecutar-preparar-empresa-de-pruebas";

/**
 * Ajusta las perillas de un cliente: `npm run plataforma:ajustar-perillas -- <ambiente> <ver|aplicar>`. Lo corre `.github/workflows/ajustar-perillas-de-cliente.yml`; el detalle está en
 * `ejecutar-ajustar-perillas-de-cliente.ts`.
 */

// Una falla que se escape no puede volcar la pila (ni el texto crudo de la red) al registro de la corrida.
function fallaInesperada(falla: unknown): void {
  console.error(
    `ERROR inesperado: ${ocultarSecretos(describirFallaDeBase(falla, process.env[PEDERNAL_DB_PLATAFORMA]), process.env["PEDERNAL_CLAVE_CONTEXTO"]?.split(":")[1])}. ` +
      "Repetir el flujo es seguro.",
  );
  process.exit(1);
}
process.on("uncaughtException", fallaInesperada);
process.on("unhandledRejection", fallaInesperada);

const modo =
  process.argv[3] === "ver" || process.argv[3] === "aplicar" ? process.argv[3] : undefined;
// En `ver` no hay conexión de plataforma: no se arma nada que la necesite.
const plataforma =
  modo === "aplicar"
    ? armarPlataforma({ registrar: (detalle) => console.error(`Entorno: ${detalle}`) })
    : null;
const leerJson = (nombre: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, "clientes", nombre), "utf8")) as unknown;
try {
  process.exitCode = await ajustarPerillasDeCliente({
    ambiente: process.argv[2],
    modo,
    entorno: process.env,
    leerEstado: leerEstadoDePerillas,
    leerDatosDelCliente: (codigo) => {
      const plan = (
        leerJson(`${codigo}.json`) as {
          plan?: { perillas?: Record<string, { encendida?: boolean }> };
        }
      ).plan;
      return {
        perillas: leerJson(`${codigo}-perillas.json`),
        encendidasEnElPlan: Object.entries(plan?.perillas ?? {})
          .filter(([, v]) => v.encendida === true)
          .map(([k]) => k),
      };
    },
    ejecutarCaso: async (caso, json, email, salida) => {
      if (plataforma === null) return { codigo: 2, datos: new Map() };
      return ejecutorDeCasos({
        entorno: process.env,
        ahora: () => new Date(),
        buscarAdmin: plataforma.buscarAdmin,
        casos: armarCasosDeLaLista(plataforma),
      })(caso, json, email, salida);
    },
    info: (linea) => console.log(linea),
    error: (linea) => console.error(linea),
    comando: (linea) => console.log(linea),
  });
} finally {
  await plataforma?.cerrar();
}

// Red de seguridad: si algún socket quedara abierto, el proceso termina igual.
setTimeout(() => process.exit(process.exitCode ?? 1), 10_000).unref();
