import { VARIABLE_DE_LA_CADENA } from "./ejecutar-crear-primer-admin";
import { VARIABLE_DEL_HOST_DE_LA_BASE, hostDeLaBaseCoincide } from "./host-de-la-base";
import { ocultarSecretos } from "../src/adaptadores/postgres/describir-falla-de-base";
import {
  EQUIPO_DE_VERCEL,
  VARIABLE_DEL_TOKEN,
  VARIABLE_DEL_TOKEN_DE_LA_CONSOLA,
  esIdDeProyectoDeVercel,
  leerPedidoDeVercel,
  leerTokenDeVercel,
} from "../src/adaptadores/vercel/plan-de-variables";
import { leerConsolaDeCliente } from "../src/adaptadores/vercel/consolas-de-clientes";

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
 * Dos SUPERFICIES (lista cerrada; dueño, 14/12/2026, «Si»: consola del hotel de solo lectura, DEC-CI-004): `web` (la app del cliente, como siempre: proyecto por id de `PROYECTOS_DE_VERCEL_DE_CLIENTES`,
 * token `PEDERNAL_VERCEL_TOKEN`, salud en `/api/salud` del dominio APP) y `consola` (la consola de plataforma dedicada del cliente: proyecto por NOMBRE de `leerConsolaDeCliente`, confirmado en la API
 * de Vercel por nombre y equipo; token PROPIO `PEDERNAL_VERCEL_TOKEN_CONSOLA`, con alcance solo a ese proyecto; verificación en `/ingreso` del host de la consola, que responde sin sesión).
 *
 * El token viaja solo en un encabezado y nunca se imprime. Salida: 0 hecho, 1 falla, 2 datos incorrectos, 3 NO VERIFICADO.
 */

export const PEDIDOS_DE_SALUD = 12;
export const ESPERA_ENTRE_PEDIDOS_EN_MS = 10_000;
const DIRECCION_TECNICA = /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/;

type Entorno = Readonly<Record<string, string | undefined>>;

/** Las superficies que se despliegan (lista cerrada). */
export const SUPERFICIES = ["web", "consola"] as const;
export type Superficie = (typeof SUPERFICIES)[number];

/** El texto como superficie, o `null` (falla cerrado) si no es una de la lista. */
export function leerSuperficie(texto: string | undefined): Superficie | null {
  return SUPERFICIES.find((s) => s === texto) ?? null;
}

/** El texto que la pantalla de ingreso de la consola muestra sin sesión (`apps/plataforma/app/ingreso/page.tsx`): la marca de que contestó la consola y no otra cosa. */
export const MARCA_DEL_INGRESO_DE_LA_CONSOLA = "Consola de plataforma";

/** A qué proyecto de Vercel va una superficie de un cliente, con qué token y cómo se lo nombra; `null` si el ambiente o la superficie no están en las listas cerradas. */
type Destino = Readonly<{
  /** Lo que se le pregunta a la API: el id (web) o el nombre (consola). */
  idONombre: string;
  por: "id" | "name";
  variableDelToken: string;
  etiqueta: string;
}>;

function destinoDe(ambiente: string | undefined, superficie: string | undefined): Destino | null {
  const pedido = leerPedidoDeVercel(ambiente);
  if (pedido === null || !ambiente?.startsWith("cliente-")) return null;
  const cual = leerSuperficie(superficie);
  if (cual === "web") {
    return {
      idONombre: pedido.proyecto,
      por: "id",
      variableDelToken: VARIABLE_DEL_TOKEN,
      etiqueta: pedido.etiqueta,
    };
  }
  const consola = cual === "consola" ? leerConsolaDeCliente(ambiente) : null;
  if (consola === null) return null;
  return {
    idONombre: consola.nombreDelProyecto,
    por: "name",
    variableDelToken: VARIABLE_DEL_TOKEN_DE_LA_CONSOLA,
    etiqueta: `la consola de ${consola.ambiente}`,
  };
}

const CUENTA_DE_VERCEL = /^[A-Za-z0-9_]{5,64}$/;

/**
 * Le pregunta a la API de Vercel por el proyecto (por id o por nombre, siempre en el equipo `alepozod`) y devuelve su id y su cuenta SOLO si la respuesta confirma exactamente lo pedido
 * (mismo id o mismo nombre, id con forma `prj_…`, cuenta con forma de cuenta). Cualquier otra cosa es un problema y no se despliega nada.
 */
export async function confirmarProyectoDeVercel(
  pedir: Pedido,
  token: string,
  idONombre: string,
  por: "id" | "name",
): Promise<Readonly<{ id: string; cuenta: string }> | Readonly<{ problema: string }>> {
  let respuesta: Readonly<{ estado: number; cuerpo: string }>;
  try {
    respuesta = await pedir(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(idONombre)}?slug=${encodeURIComponent(EQUIPO_DE_VERCEL)}`,
      { authorization: `Bearer ${token}` },
    );
  } catch {
    return { problema: "no se pudo consultar el proyecto en Vercel (red o tiempo)" };
  }
  if (respuesta.estado !== 200) {
    return {
      problema: `Vercel contestó ${String(respuesta.estado)} al consultar el proyecto: el token no tiene alcance a ese proyecto o el proyecto no existe`,
    };
  }
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(respuesta.cuerpo);
  } catch {
    cuerpo = null;
  }
  const datos =
    typeof cuerpo === "object" && cuerpo !== null ? (cuerpo as Record<string, unknown>) : {};
  const id = datos["id"];
  const cuenta = datos["accountId"];
  if (
    datos[por] !== idONombre ||
    !esIdDeProyectoDeVercel(id) ||
    typeof cuenta !== "string" ||
    !CUENTA_DE_VERCEL.test(cuenta)
  ) {
    return { problema: "la respuesta de Vercel no confirma el proyecto pedido" };
  }
  return { id, cuenta };
}
type Pedido = (
  url: string,
  encabezados?: Readonly<Record<string, string>>,
) => Promise<Readonly<{ estado: number; cuerpo: string }>>;

export type EntradaDeDatosDelDespliegue = Readonly<{
  ambiente: string | undefined;
  /** `web` o `consola` (lista cerrada). */
  superficie: string | undefined;
  entorno: Entorno;
  pedir: Pedido;
  entregar: (linea: string) => void;
  info: (linea: string) => void;
  error: (linea: string) => void;
}>;

export async function datosDelDespliegue(entrada: EntradaDeDatosDelDespliegue): Promise<number> {
  const destino = destinoDe(entrada.ambiente, entrada.superficie);
  const token = leerTokenDeVercel(entrada.entorno, destino?.variableDelToken);
  const secreto = "token" in token ? token.token : undefined;
  const error = (linea: string) => entrada.error(ocultarSecretos(linea, secreto));
  if (destino === null) {
    error(
      "ERROR: el ambiente no es un cliente de la lista cerrada, o la superficie no es web ni una consola de la lista. No se hizo nada.",
    );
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
    error(`ERROR: ${destino.variableDelToken} falta o no tiene la forma pedida. No se hizo nada.`);
    return 2;
  }
  const proyecto = await confirmarProyectoDeVercel(
    entrada.pedir,
    token.token,
    destino.idONombre,
    destino.por,
  );
  if ("problema" in proyecto) {
    error(`ERROR: ${proyecto.problema} (${destino.etiqueta}). No se hizo nada.`);
    return 1;
  }
  entrada.entregar(`VERCEL_ORG_ID=${proyecto.cuenta}`);
  entrada.entregar(`VERCEL_PROJECT_ID=${proyecto.id}`);
  entrada.info(`Proyecto de ${destino.etiqueta} confirmado en Vercel; se despliega a producción.`);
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
  /** `web` (`/api/salud` del dominio APP del cliente) o `consola` (`/ingreso` del host de la consola del cliente). */
  superficie: string | undefined;
  /** Lee `scripts/clientes/<codigo>.json` (lo inyecta el ejecutable; las pruebas, un objeto). */
  leerDatosDelCliente: (codigo: string) => unknown;
  pedir: Pedido;
  esperar: (milisegundos: number) => Promise<void>;
  info: (linea: string) => void;
  error: (linea: string) => void;
}>;

export async function verificarEnElDominio(entrada: EntradaDeVerificacion): Promise<number> {
  if (destinoDe(entrada.ambiente, entrada.superficie) === null || entrada.ambiente === undefined) {
    entrada.error(
      "ERROR: el ambiente no es un cliente de la lista cerrada, o la superficie no es web ni una consola de la lista. No se verificó nada.",
    );
    return 2;
  }
  const consola = leerSuperficie(entrada.superficie) === "consola";
  if (consola) {
    const host = leerConsolaDeCliente(entrada.ambiente)?.host;
    if (host === undefined) {
      entrada.error("ERROR: el cliente no tiene consola en la lista cerrada. No se verificó nada.");
      return 2;
    }
    return pedirHastaQueConteste(entrada, `https://${host}/ingreso`, (cuerpo) =>
      cuerpo.includes(MARCA_DEL_INGRESO_DE_LA_CONSOLA),
    );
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
  return pedirHastaQueConteste(entrada, `https://${host}/api/salud`, (cuerpo) => {
    try {
      return (JSON.parse(cuerpo) as { ok?: unknown }).ok === true;
    } catch {
      return false;
    }
  });
}

/**
 * Pide la dirección hasta `PEDIDOS_DE_SALUD` veces: LISTO (0) con un 200 cuyo cuerpo pasa `sano`; NO VERIFICADO (3) ante una redirección 3xx, 401 o 403 (no se sigue ni se reintenta);
 * FALLA (1) si se agotan los intentos.
 */
async function pedirHastaQueConteste(
  entrada: Pick<EntradaDeVerificacion, "pedir" | "esperar" | "info" | "error">,
  url: string,
  sano: (cuerpo: string) => boolean,
): Promise<number> {
  let ultimo: number | null = null;
  for (let intento = 1; intento <= PEDIDOS_DE_SALUD; intento += 1) {
    try {
      const respuesta = await entrada.pedir(url);
      ultimo = respuesta.estado;
      if (respuesta.estado === 200 && sano(respuesta.cuerpo)) {
        entrada.info(`LISTO: ${url} contestó 200 con lo esperado.`);
        return 0;
      }
      if (
        (respuesta.estado >= 300 && respuesta.estado < 400) ||
        respuesta.estado === 401 ||
        respuesta.estado === 403
      ) {
        entrada.error(
          `NO VERIFICADO: ${url} contestó ${String(respuesta.estado)} (una redirección o una protección, no la respuesta esperada). No se sigue la redirección y esto NO es un OK: mirá el dominio y el estado del despliegue en Vercel.`,
        );
        return 3;
      }
    } catch {
      ultimo = null;
    }
    if (intento < PEDIDOS_DE_SALUD) await entrada.esperar(ESPERA_ENTRE_PEDIDOS_EN_MS);
  }
  entrada.error(
    `ERROR: ${url} no contestó 200 con lo esperado tras ${String(PEDIDOS_DE_SALUD)} intentos (último estado: ${ultimo === null ? "sin respuesta" : String(ultimo)}).`,
  );
  return 1;
}

export type EntradaDeComprobacion = Readonly<{
  ambiente: string | undefined;
  /** `web` o `consola` (lista cerrada). */
  superficie: string | undefined;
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
  const destino = destinoDe(entrada.ambiente, entrada.superficie);
  const token = leerTokenDeVercel(entrada.entorno, destino?.variableDelToken);
  const secreto = "token" in token ? token.token : undefined;
  const error = (linea: string) => entrada.error(ocultarSecretos(linea, secreto));
  if (destino === null || "problema" in token) {
    error(
      "ERROR: ambiente o superficie fuera de la lista cerrada, o sin token de Vercel. No se emite nada.",
    );
    return 2;
  }
  const direccion = (entrada.direccion ?? "").trim();
  if (!DIRECCION_TECNICA.test(direccion)) {
    error(
      "ERROR: la dirección del despliegue no tiene la forma https://<nombre>.vercel.app. No se emite nada.",
    );
    return 2;
  }
  // La web ya tiene el id en la lista cerrada; la consola se resuelve por nombre (y se confirma) antes de listar sus despliegues.
  let idDelProyecto = destino.idONombre;
  if (destino.por === "name") {
    const proyecto = await confirmarProyectoDeVercel(
      entrada.pedir,
      token.token,
      destino.idONombre,
      "name",
    );
    if ("problema" in proyecto) {
      error(`ERROR: ${proyecto.problema} (${destino.etiqueta}). No se emite nada.`);
      return 1;
    }
    idDelProyecto = proyecto.id;
  }
  let respuesta: Readonly<{ estado: number; cuerpo: string }>;
  try {
    respuesta = await entrada.pedir(
      `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(idDelProyecto)}&target=production&limit=1&slug=${encodeURIComponent(EQUIPO_DE_VERCEL)}`,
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
