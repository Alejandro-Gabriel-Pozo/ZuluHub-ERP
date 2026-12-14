import { pathToFileURL } from "node:url";
import {
  generarFichaDePantalla,
  type OpcionesDeFicha,
} from "./ejecutar-generar-ficha-de-pantalla.ts";

/**
 * Arma el esqueleto de la ficha de una pantalla NUEVA (y lo mínimo que se puede registrar sin inventar nada en
 * `funciones.json` y `alcanzabilidad.json`; ver `ejecutar-generar-ficha-de-pantalla.ts`). Nunca escribe código de UI
 * ni inventa botones, estados o textos: eso lo completa el ingeniero a mano, con su fuente.
 *
 * Uso:
 *   npm run pantallas:nueva-ficha -- --nombre medios-de-pago-nuevo --modulo caja
 *   npm run pantallas:nueva-ficha -- --nombre medios-de-pago-nuevo --modulo caja \
 *     --ruta web:/s/app/caja/medios-de-pago-nuevo \
 *     --funcion caja.verMediosDePagoNuevo --funcion caja.crearMedioDePagoNuevo \
 *     --archivo apps/web/app/s/app/\(operacion\)/caja/medios-de-pago-nuevo/page.tsx
 *
 * --nombre   (obligatorio) el id de la pantalla, en minúsculas y con guiones: la ficha sale en
 *            src/capacidades/pantallas/ficha-de-<nombre>.ts.
 * --modulo   (obligatorio) el área de la pantalla (la misma que el prefijo de --funcion), por ejemplo «ventas».
 * --ruta     (opcional) la ruta con que la pantalla queda en funciones.json y alcanzabilidad.json
 *            («web:/s/app/…» o «plataforma:/…»). Sin ella no se toca ningún registro.
 * --funcion  (opcional, repetible) un caso de uso o consulta («area.nombre») que esta pantalla atiende. Necesita
 *            --ruta.
 * --archivo  (opcional, repetible) un archivo real de la pantalla que ya se conozca, para `archivos` de la ficha.
 */

type ArgumentosLeidos =
  | Readonly<{ ok: true; opciones: OpcionesDeFicha }>
  | Readonly<{ ok: false; problemas: readonly string[] }>;

function leerArgumentos(argumentos: readonly string[]): ArgumentosLeidos {
  const problemas: string[] = [];
  let nombre: string | undefined;
  let modulo: string | undefined;
  let ruta: string | undefined;
  const funciones: string[] = [];
  const archivos: string[] = [];

  const valorDe = (bandera: string, indice: number): string | undefined => {
    const valor = argumentos[indice + 1];
    if (valor === undefined || valor.startsWith("--")) {
      problemas.push(`${bandera} necesita un valor`);
      return undefined;
    }
    return valor;
  };

  for (let i = 0; i < argumentos.length; i++) {
    const argumento = argumentos[i];
    switch (argumento) {
      case "--nombre": {
        if (nombre !== undefined) problemas.push("--nombre está repetido");
        nombre = valorDe("--nombre", i);
        i++;
        break;
      }
      case "--modulo": {
        if (modulo !== undefined) problemas.push("--modulo está repetido");
        modulo = valorDe("--modulo", i);
        i++;
        break;
      }
      case "--ruta": {
        if (ruta !== undefined) problemas.push("--ruta está repetida");
        ruta = valorDe("--ruta", i);
        i++;
        break;
      }
      case "--funcion": {
        const valor = valorDe("--funcion", i);
        if (valor !== undefined) funciones.push(valor);
        i++;
        break;
      }
      case "--archivo": {
        const valor = valorDe("--archivo", i);
        if (valor !== undefined) archivos.push(valor);
        i++;
        break;
      }
      default:
        problemas.push(`argumento desconocido: ${argumento}`);
    }
  }
  if (nombre === undefined) problemas.push("falta --nombre");
  if (modulo === undefined) problemas.push("falta --modulo");
  if (problemas.length > 0) return { ok: false, problemas };
  return {
    ok: true,
    opciones: { nombre: nombre as string, modulo: modulo as string, ruta, funciones, archivos },
  };
}

export function principal(argumentos: readonly string[], raiz: string): number {
  if (argumentos.includes("--ayuda") || argumentos.includes("-h")) {
    console.log(
      "Uso: npm run pantallas:nueva-ficha -- --nombre <nombre> --modulo <modulo> [--ruta <web:/… | plataforma:/…>] [--funcion <area.nombre>]… [--archivo <ruta>]…",
    );
    return 0;
  }
  const leidos = leerArgumentos(argumentos);
  if (!leidos.ok) {
    console.error("Uso incorrecto:");
    for (const problema of leidos.problemas) console.error(`  - ${problema}`);
    return 2;
  }
  const salida = generarFichaDePantalla(leidos.opciones, raiz);
  if (!salida.ok) {
    console.error("No se generó nada:");
    for (const problema of salida.problemas) console.error(`  - ${problema}`);
    return 1;
  }
  console.log(`Ficha creada: ${salida.resultado.archivoDeFicha}`);
  if (salida.resultado.funcionesRegistradas.length > 0) {
    console.log(
      `Funciones registradas en funciones.json: ${salida.resultado.funcionesRegistradas.join(", ")}`,
    );
  }
  if (salida.resultado.huerfanaAgregada !== null) {
    console.log(`Declarada huérfana en alcanzabilidad.json: ${salida.resultado.huerfanaAgregada}`);
  }
  console.log("Qué falta completar a mano:");
  for (const aviso of salida.resultado.avisos) console.log(`  - ${aviso}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  // La raíz es el directorio de trabajo (`npm run` ya corre desde la raíz del repo), no la carpeta del
  // script: así una prueba puede apuntarlo a un repositorio de juguete con `cwd`, sin tocar el real.
  process.exitCode = principal(process.argv.slice(2), process.cwd());
}
