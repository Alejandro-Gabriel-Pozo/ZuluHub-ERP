import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import { leerEstadoDeModulos } from "../src/adaptadores/postgres/estado-de-modulos";
import { leerEstadoDePerillas } from "../src/adaptadores/postgres/estado-de-perillas";
import { armarPlataforma } from "../src/composicion/plataforma";
import { PEDERNAL_DB_PLATAFORMA } from "../src/composicion/entorno-de-plataforma";
import { activarModulosDeCliente } from "./ejecutar-activar-modulos-de-cliente";
import { armarCasosDeLaLista } from "./ejecutar-caso-desde-archivo";
import { ejecutorDeCasos } from "./ejecutar-preparar-empresa-de-pruebas";

/**
 * Activa (o desactiva) los módulos de un cliente: `npm run plataforma:activar-modulos -- <ambiente> <ver|aplicar|desactivar|todo> [<módulos separados por comas>]`. Lo corre `.github/workflows/activar-modulos-de-cliente.yml`; el detalle
 * está en `ejecutar-activar-modulos-de-cliente.ts`.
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
  process.argv[3] === "ver" ||
  process.argv[3] === "aplicar" ||
  process.argv[3] === "desactivar" ||
  process.argv[3] === "todo"
    ? process.argv[3]
    : undefined;
// En `ver` no hay conexión de plataforma: no se arma nada que la necesite.
const plataforma =
  modo === "aplicar" || modo === "desactivar" || modo === "todo"
    ? armarPlataforma({ registrar: (detalle) => console.error(`Entorno: ${detalle}`) })
    : null;
try {
  process.exitCode = await activarModulosDeCliente({
    ambiente: process.argv[2],
    modo,
    seleccion: process.argv[4],
    entorno: process.env,
    leerEstado: leerEstadoDeModulos,
    leerEstadoDePerillas,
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
