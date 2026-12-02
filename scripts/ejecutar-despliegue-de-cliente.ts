import { VARIABLE_DE_LA_CADENA } from "./ejecutar-crear-primer-admin";
import { VARIABLE_DEL_HOST_DE_LA_BASE, hostDeLaBaseCoincide } from "./host-de-la-base";
import { ocultarSecretos } from "../src/adaptadores/postgres/describir-falla-de-base";
import {
  EQUIPO_DE_VERCEL,
  VARIABLE_DEL_TOKEN,
  leerPedidoDeVercel,
  leerTokenDeVercel,
} from "../src/adaptadores/vercel/plan-de-variables";

/**
 * Lo que rodea al despliegue de la web de un CLIENTE (`desplegar-cliente.yml`; PRIMER-DESPLIEGUE.md, H.5). El despliegue en sí lo hace la CLI de Vercel (versión fija en el workflow); acá
 * están las dos partes que son nuestras y se pueden probar:
 *
 *  1. `datosDelDespliegue`: de la LISTA CERRADA de clientes sale el proyecto (nunca de una entrada), se le pregunta a Vercel a qué cuenta pertenece y se entregan al runner `VERCEL_ORG_ID` y
 *     `VERCEL_PROJECT_ID` (lo que la CLI lee para saber adónde desplegar, sin carpeta `.vercel`). Si Vercel no confirma que ese proyecto existe y a quién pertenece, no se despliega nada.
 *  2. `verificarEnElDominio`: contra el dominio REAL del cliente (el host de la superficie APP de `scripts/clientes/<codigo>.json`, de la lista cerrada; nunca una entrada), pide `https://<host>/api/salud`
 *     con reintentos (un despliegue recién hecho tarda en responder). La dirección técnica del despliegue (`*.vercel.app`) está protegida por Vercel (302 al login) y NO sirve de prueba. Antes, el workflow corre
 *     `comprobarUltimoDespliegue`, que ata el dominio a ESTE despliegue (el último de producción es el recién hecho y está READY): si no puede atarlo, no se verifica.
 *     Resultado: LISTO (200 con `{"ok":true}`), NO VERIFICADO (cualquier redirección 3xx, 401 o 403: no se reintenta y NO es un OK) o FALLA.
 *
 * El token viaja solo en un encabezado y nunca se imprime. Salida: 0 hecho, 1 falla, 2 datos incorrectos, 3 NO VERIFICADO.
 */

export const PEDIDOS_DE_SALUD = 12;
export const ESPERA_ENTRE_PEDIDOS_EN_MS = 10_000;
const DIRECCION_TECNICA = /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/;

type Entorno = Readonly<Record<string, string | undefined>>;
type Pedido = (
  url: string,
  encabezados?: Readonly<Record<string, string>>,
) => Promise<Readonly<{ estado: number; cuerpo: string }>>;

export type EntradaDeDatosDelDespliegue = Readonly<{
  ambiente: string | undefined;
  entorno: Entorno;
  pedir: Pedido;
  entregar: (linea: string) => void;
  info: (linea: string) => void;
  error: (linea: string) => void;
}>;

export async function datosDelDespliegue(entrada: EntradaDeDatosDelDespliegue): Promise<number> {
  const token = leerTokenDeVercel(entrada.entorno);
  const secreto = "token" in token ? token.token : undefined;
  const error = (linea: string) => entrada.error(ocultarSecretos(linea, secreto));
  const pedido = leerPedidoDeVercel(entrada.ambiente);
  if (pedido === null || !entrada.ambiente?.startsWith("cliente-")) {
    error("ERROR: el ambiente no es un cliente de la lista cerrada. No se hizo nada.");
    return 2;
  }
  if (
    !hostDeLaBaseCoincide(
      entrada.entorno[VARIABLE_DE_LA_CADENA],
      entrada.entorno[VARIABLE_DEL_HOST_DE_LA_BASE],
    )
  ) {
    error(
      `ERROR: el host de ${VARIABLE_DE_LA_CADENA} no es el declarado en ${VARIABLE_DEL_HOST_DE_LA_BASE}. No se hizo nada.`,
    );
    return 2;
  }
  if ("problema" in token) {
    error(`ERROR: ${VARIABLE_DEL_TOKEN} falta o no tiene la forma pedida. No se hizo nada.`);
    return 2;
  }
  let respuesta: Readonly<{ estado: number; cuerpo: string }>;
  try {
    respuesta = await entrada.pedir(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(pedido.proyecto)}?slug=${encodeURIComponent(EQUIPO_DE_VERCEL)}`,
      { authorization: `Bearer ${token.token}` },
    );
  } catch {
    error("ERROR: no se pudo consultar el proyecto en Vercel (red o tiempo). No se hizo nada.");
    return 1;
  }
  if (respuesta.estado !== 200) {
    error(
      `ERROR: Vercel contestó ${String(respuesta.estado)} al consultar el proyecto del cliente: el token no tiene alcance a ese proyecto o el proyecto no existe. No se hizo nada.`,
    );
    return 1;
  }
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(respuesta.cuerpo);
  } catch {
    cuerpo = null;
  }
  const datos =
    typeof cuerpo === "object" && cuerpo !== null ? (cuerpo as Record<string, unknown>) : {};
  const cuenta = datos["accountId"];
  if (
    datos["id"] !== pedido.proyecto ||
    typeof cuenta !== "string" ||
    !/^[A-Za-z0-9_]{5,64}$/.test(cuenta)
  ) {
    error("ERROR: la respuesta de Vercel no confirma el proyecto del cliente. No se hizo nada.");
    return 1;
  }
  entrada.entregar(`VERCEL_ORG_ID=${cuenta}`);
  entrada.entregar(`VERCEL_PROJECT_ID=${pedido.proyecto}`);
  entrada.info(`Proyecto de ${pedido.etiqueta} confirmado en Vercel; se despliega a producción.`);
  return 0;
}

/** Un nombre de dominio en minúsculas: etiquetas de letras, dígitos y guion separadas por puntos, con al menos un punto (lista de lo permitido; sin esquema, puerto, ruta ni arroba). */
const HOST_DEL_CLIENTE =
  /^(?=.{4,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** El host de la superficie APP de los datos versionados del cliente; `null` si no hay exactamente uno o no tiene la forma permitida. */
export function hostDeLaAppDelCliente(datos: unknown): string | null {
  const dominios = (datos as { dominios?: unknown } | null)?.dominios;
  if (!Array.isArray(dominios)) return null;
  const apps = dominios.filter(
    (d): d is Record<string, unknown> =>
      typeof d === "object" && d !== null && (d as Record<string, unknown>)["superficie"] === "APP",
  );
  const host = apps.length === 1 ? apps[0]?.["host"] : undefined;
  return typeof host === "string" && HOST_DEL_CLIENTE.test(host) ? host : null;
}

export type EntradaDeVerificacion = Readonly<{
  /** El ambiente del cliente (lista cerrada): de él sale el archivo y el host; nunca el host. */
  ambiente: string | undefined;
  /** Lee `scripts/clientes/<codigo>.json` (lo inyecta el ejecutable; las pruebas, un objeto). */
  leerDatosDelCliente: (codigo: string) => unknown;
  pedir: Pedido;
  esperar: (milisegundos: number) => Promise<void>;
  info: (linea: string) => void;
  error: (linea: string) => void;
}>;

export async function verificarEnElDominio(entrada: EntradaDeVerificacion): Promise<number> {
  if (leerPedidoDeVercel(entrada.ambiente) === null || !entrada.ambiente?.startsWith("cliente-")) {
    entrada.error("ERROR: el ambiente no es un cliente de la lista cerrada. No se verificó nada.");
    return 2;
  }
  const codigo = entrada.ambiente.slice("cliente-".length);
  let host: string | null;
  try {
    host = hostDeLaAppDelCliente(entrada.leerDatosDelCliente(codigo));
  } catch {
    host = null;
  }
  if (host === null) {
    entrada.error(
      `ERROR: no se pudo sacar el dominio de la app del cliente (scripts/clientes/${codigo}.json: tiene que haber exactamente un dominio de superficie APP con forma de nombre de dominio). No se verificó nada.`,
    );
    return 2;
  }
  let ultimo: number | null = null;
  for (let intento = 1; intento <= PEDIDOS_DE_SALUD; intento += 1) {
    try {
      const respuesta = await entrada.pedir(`https://${host}/api/salud`);
      ultimo = respuesta.estado;
      if (respuesta.estado === 200) {
        let ok = false;
        try {
          ok = (JSON.parse(respuesta.cuerpo) as { ok?: unknown }).ok === true;
        } catch {
          ok = false;
        }
        if (ok) {
          entrada.info(`LISTO: https://${host}/api/salud contestó 200 con ok=true.`);
          return 0;
        }
      }
      if (
        (respuesta.estado >= 300 && respuesta.estado < 400) ||
        respuesta.estado === 401 ||
        respuesta.estado === 403
      ) {
        entrada.error(
          `NO VERIFICADO: https://${host}/api/salud contestó ${String(respuesta.estado)} (una redirección o una protección, no la salud). No se sigue la redirección y esto NO es un OK: mirá el dominio y el estado del despliegue en Vercel.`,
        );
        return 3;
      }
    } catch {
      ultimo = null;
    }
    if (intento < PEDIDOS_DE_SALUD) await entrada.esperar(ESPERA_ENTRE_PEDIDOS_EN_MS);
  }
  entrada.error(
    `ERROR: https://${host}/api/salud no contestó 200 con ok=true tras ${String(PEDIDOS_DE_SALUD)} intentos (último estado: ${ultimo === null ? "sin respuesta" : String(ultimo)}).`,
  );
  return 1;
}

export type EntradaDeComprobacion = Readonly<{
  ambiente: string | undefined;
  /** Lo que imprimió la CLI de Vercel como dirección del despliegue que se acaba de hacer. */
  direccion: string | undefined;
  entorno: Entorno;
  pedir: Pedido;
  info: (linea: string) => void;
  error: (linea: string) => void;
}>;

/**
 * Antes de emitir una invitación (reemisión): comprueba con la API de Vercel que el ÚLTIMO despliegue de producción del proyecto del cliente es el que se acaba de hacer y está `READY` (`/api/salud` está
 * protegida y no sirve). Es el modo de falla del incidente del 27/11/2026: el mail salió con un despliegue que no tenía el secreto nuevo. Si no se puede confirmar, no se emite. Salida: 0 confirmado, 1 no
 * coincide o no está listo o falla la consulta, 2 datos incorrectos.
 */
export async function comprobarUltimoDespliegue(entrada: EntradaDeComprobacion): Promise<number> {
  const token = leerTokenDeVercel(entrada.entorno);
  const secreto = "token" in token ? token.token : undefined;
  const error = (linea: string) => entrada.error(ocultarSecretos(linea, secreto));
  const pedido = leerPedidoDeVercel(entrada.ambiente);
  if (pedido === null || !entrada.ambiente?.startsWith("cliente-") || "problema" in token) {
    error("ERROR: ambiente fuera de la lista cerrada o sin token de Vercel. No se emite nada.");
    return 2;
  }
  const direccion = (entrada.direccion ?? "").trim();
  if (!DIRECCION_TECNICA.test(direccion)) {
    error(
      "ERROR: la dirección del despliegue no tiene la forma https://<nombre>.vercel.app. No se emite nada.",
    );
    return 2;
  }
  let respuesta: Readonly<{ estado: number; cuerpo: string }>;
  try {
    respuesta = await entrada.pedir(
      `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(pedido.proyecto)}&target=production&limit=1&slug=${encodeURIComponent(EQUIPO_DE_VERCEL)}`,
      { authorization: `Bearer ${token.token}` },
    );
  } catch {
    error(
      "ERROR: no se pudo consultar el último despliegue en Vercel (red o tiempo). No se emite nada.",
    );
    return 1;
  }
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(respuesta.cuerpo);
  } catch {
    cuerpo = null;
  }
  const lista = (cuerpo as { deployments?: unknown } | null)?.deployments;
  const ultimo = Array.isArray(lista)
    ? (lista[0] as Record<string, unknown> | undefined)
    : undefined;
  if (respuesta.estado !== 200 || ultimo === undefined) {
    error(
      `ERROR: Vercel no devolvió el último despliegue de producción (estado ${String(respuesta.estado)}). No se emite nada.`,
    );
    return 1;
  }
  const url = typeof ultimo["url"] === "string" ? `https://${ultimo["url"].toLowerCase()}` : "";
  if (url !== direccion.toLowerCase()) {
    error(
      "ERROR: el último despliegue de producción NO es el que se acaba de hacer (otro despliegue lo reemplazó o la CLI no lo registró). No se emite nada.",
    );
    return 1;
  }
  if (ultimo["state"] !== "READY" && ultimo["readyState"] !== "READY") {
    error(
      "ERROR: el último despliegue de producción todavía no está listo (READY). No se emite nada.",
    );
    return 1;
  }
  entrada.info(
    "CONFIRMADO: el último despliegue de producción es el recién hecho y está listo (READY).",
  );
  return 0;
}
