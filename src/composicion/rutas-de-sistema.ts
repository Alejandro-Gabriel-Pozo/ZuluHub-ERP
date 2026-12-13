import { randomBytes } from "node:crypto";
import { textoDeExcepcionSegura } from "../adaptadores/trabajos/error-seguro";
import type { ProcesadorDeTrabajos } from "../adaptadores/trabajos/procesador";
import { referenciaDeError } from "../plataforma/dominio/referencia";
import type { BarridoDeAutenticacion } from "../puertos/autenticacion";
import { autorizadoPorElCron } from "./autorizacion-de-cron";

/**
 * Las rutas de sistema de la web (web-armazon §5.2, §5.5 y §8.1 W6): `/api/trabajos/cron`, `/api/salud` y, desde
 * que la CSP declara `report-to`/`report-uri`, el reporte de violaciones de la CSP. Viven acá, y no en la
 * carpeta de la ruta, para probarse sin levantar Next: la ruta solo les pasa el pedido y las dependencias. La
 * puerta (`proxy.ts`) las deja pasar en CUALQUIER host (lista cerrada, `RUTAS_DE_SISTEMA`), así que cada una se
 * defiende sola.
 *
 * Toda respuesta: `Cache-Control: private, no-store`, `X-Robots-Tag: noindex` y ninguna cookie. Ningún error
 * interno sale con detalle (ADR-016): el detalle va al registro del servidor; quien llamó recibe un código y
 * una referencia `PD-…`.
 *
 * COSTURA CON W5: el traductor de errores común (`aRespuesta`, ADR-016) lo crea W5 en paralelo. Hasta que
 * aterrice, `respuestaDeFallaInterna` hace de traductor mínimo (el mismo contrato que `ruta-de-ingreso.ts`:
 * código estable + referencia); cuando exista `aRespuesta` se reemplaza esta función por él.
 */

const SIN_CACHE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } as const;
const JSON_SIN_CACHE = { ...SIN_CACHE, "Content-Type": "application/json" } as const;

/** Cuántos trabajos como máximo procesa cada llamada del cron (la cola es un respaldo del despacho inmediato). */
export const LIMITE_DE_TRABAJOS_POR_PASADA = 50;

type AzarDeReferencia = () => Uint8Array;

function respuestaDeFallaInterna(
  detalle: string,
  registrar: (detalle: string) => void,
  azar: AzarDeReferencia,
): Response {
  const referencia = referenciaDeError(azar());
  try {
    registrar(`${referencia} ${detalle}`);
  } catch {
    // Un registro que falla no puede tapar la respuesta.
  }
  return new Response(JSON.stringify({ codigo: "ERROR_INTERNO", referencia }), {
    status: 500,
    headers: JSON_SIN_CACHE,
  });
}

// ---------------------------------------------------------------------------------------------------------
// Cron de trabajos
// ---------------------------------------------------------------------------------------------------------

export type DependenciasDelCron = Readonly<{
  /** El valor de `CRON_SECRET`. Lanza si falta o no sirve (el cron falla cerrado). */
  secreto: () => string;
  procesador: () => ProcesadorDeTrabajos;
  barrido: () => BarridoDeAutenticacion;
  /**
   * Encola la reconciliación de fiscal de cada empresa que factura (`fiscal.reconciliar`, §B.4.7). Va ANTES del despacho,
   * para que esta misma pasada la tome. Si falta, no se encola nada (la facturación no está cableada).
   */
  reconciliaciones?: (ahora: Date) => Promise<unknown>;
  ahora: () => Date;
  /** Registro del servidor: recibe el detalle de un fallo. Nunca sale en una respuesta ni lleva datos personales. */
  registrar: (detalle: string) => void;
  /** Solo para las pruebas: el azar de la referencia. */
  azar?: AzarDeReferencia;
}>;

/** 401 sin cuerpo y sin pista de por qué: sin secreto, con otro, o con el servidor mal configurado. */
function sinAutorizar(): Response {
  return new Response(null, { status: 401, headers: SIN_CACHE });
}

/**
 * Qué hace el cron de Vercel (una vez por día mientras sea Hobby). Autorizado con `CRON_SECRET`:
 *  0. Encola la reconciliación de fiscal de cada empresa que factura (si está cableada), antes del despacho.
 *  1. El despacho de la cola de trabajos: toma y ejecuta los pendientes o vencidos (reintentos incluidos).
 *     Dos llamadas a la vez no duplican nada: el procesador toma cada trabajo con un `UPDATE` condicionado,
 *     y quien pierde la carrera no ejecuta (ADR-007).
 *  2. El barrido de sesiones, verificaciones y contadores de pedidos vencidos de la autenticación (W3b).
 * `ahora` se toma UNA vez y sirve para las dos tareas. Una tarea que falla no impide la otra; si alguna falló,
 * la respuesta es 500 con referencia (así el registro del cron de Vercel lo muestra) y el detalle queda en el
 * registro del servidor. Es idempotente: repetirlo no hace nada de más.
 */
export async function atenderCron(
  pedido: Request,
  dependencias: DependenciasDelCron,
): Promise<Response> {
  const azar = dependencias.azar ?? (() => randomBytes(4));
  let secreto: string;
  try {
    secreto = dependencias.secreto();
  } catch (error) {
    // Servidor mal configurado: al que llama se le dice lo mismo que a cualquiera (sin oráculo), y el dueño lo
    // ve en el registro. Los nombres de las variables que faltan los registra la composición, nunca los valores.
    const detalle = error instanceof Error ? error.name : "falla que no es un Error";
    try {
      dependencias.registrar(`[cron] sin secreto utilizable (${detalle})`);
    } catch {
      // Un registro que falla no cambia la respuesta.
    }
    return sinAutorizar();
  }
  if (!autorizadoPorElCron(pedido.headers.get("authorization"), secreto)) return sinAutorizar();

  const ahora = dependencias.ahora();
  const fallas: string[] = [];
  const tarea = async <T>(nombre: string, trabajo: () => Promise<T>): Promise<T | null> => {
    try {
      return await trabajo();
    } catch (error) {
      fallas.push(`${nombre}: ${textoDeExcepcionSegura(error)}`);
      return null;
    }
  };
  // Primero encolar: el despacho de esta pasada ya toma lo recién encolado. Una falla acá no frena lo demás.
  const encolar = dependencias.reconciliaciones;
  const reconciliaciones =
    encolar === undefined ? null : await tarea("reconciliaciones", () => encolar(ahora));
  const [despacho, barrido] = await Promise.all([
    tarea("despacho", () =>
      dependencias
        .procesador()
        .procesarPendientes({ ahora, limite: LIMITE_DE_TRABAJOS_POR_PASADA }),
    ),
    tarea("barrido", () => dependencias.barrido().barrerVencidos(ahora)),
  ]);
  if (fallas.length > 0) {
    return respuestaDeFallaInterna(`[cron] ${fallas.join(" | ")}`, dependencias.registrar, azar);
  }
  return new Response(
    JSON.stringify({
      ok: true,
      despacho,
      barrido,
      ...(dependencias.reconciliaciones === undefined ? {} : { reconciliaciones }),
    }),
    { status: 200, headers: JSON_SIN_CACHE },
  );
}

// ---------------------------------------------------------------------------------------------------------
// Salud
// ---------------------------------------------------------------------------------------------------------

export type DependenciasDeLaSalud = Readonly<{
  /** `true` si la base responde. No lanza (si lanzara, es «no ok»). */
  baseResponde: () => Promise<boolean>;
}>;

/**
 * `/api/salud`: ¿responde la base con el rol limitado de la aplicación? Pública y sin datos: `{"ok":true}` con
 * 200, o `{"ok":false}` con 503, y nada más (ni el motivo, ni nombres, ni versiones, ni referencia). Falla
 * cerrado: ante cualquier duda, «no ok». El detalle de por qué falla lo registra quien arma `baseResponde`.
 */
export async function atenderSalud(dependencias: DependenciasDeLaSalud): Promise<Response> {
  let ok: boolean;
  try {
    ok = (await dependencias.baseResponde()) === true;
  } catch {
    ok = false;
  }
  return new Response(JSON.stringify({ ok }), {
    status: ok ? 200 : 503,
    headers: JSON_SIN_CACHE,
  });
}

// ---------------------------------------------------------------------------------------------------------
// Reporte de violaciones de la CSP
// ---------------------------------------------------------------------------------------------------------

/** Un reporte de violación de la CSP, ya normalizado (las claves que de verdad importan para diagnosticar). */
export type ReporteCsp = Readonly<{
  documentUri: string | null;
  violatedDirective: string | null;
  effectiveDirective: string | null;
  blockedUri: string | null;
}>;

/** Tope de largo de cada campo del reporte, ya saneado: ningún campo real de un navegador lo necesita; evita que un valor absurdo infle el registro. */
const TOPE_DE_LARGO_DE_CAMPO = 256;

/**
 * La FORMA de las palabras clave que `blocked-uri`/`blockedURL` puede traer SIN ser una URL (CSP3 §5.3: minúsculas
 * y guiones, hasta 32 caracteres; cubre `inline`, `self`, la de un `eval` bloqueado y las de Trusted Types, sin
 * escribir ninguna palabra puntual). Lista de permisos por forma, no por palabra (nace cerrado): cualquier otro
 * texto que no parsee como URL ni tenga esta forma se descarta (`null`) en vez de pasar tal cual al registro.
 */
const FORMA_DE_PALABRA_CLAVE_DE_BLOQUEO = /^[a-z][a-z-]{0,31}$/;

const comoTexto = (valor: unknown): string | null =>
  typeof valor === "string" && valor.length > 0 ? valor : null;

const acotar = (texto: string): string => texto.slice(0, TOPE_DE_LARGO_DE_CAMPO);

/** Un campo de texto simple (nombre de directiva): se acota, nunca se interpreta como URL. */
const comoCampoAcotado = (valor: unknown): string | null => {
  const texto = comoTexto(valor);
  return texto === null ? null : acotar(texto);
};

/**
 * `document-uri`/`blocked-uri` pueden traer la query o el fragmento de la página real (un link de invitación o
 * de restablecer clave lleva el token ahí): se guarda solo origen + camino, nunca `?query` ni `#fragmento`.
 * Lo que no parsea como URL se guarda tal cual SOLO si tiene la forma de palabra clave de arriba; el resto se
 * descarta (nace cerrado: ante la duda, `null`, no un texto sin revisar).
 */
const comoUrlSegura = (valor: unknown): string | null => {
  const texto = comoTexto(valor);
  // Stryker disable next-line ConditionalExpression: mutante equivalente: sin la guarda, `null` llega a `new URL` como el texto «null» (lanza igual) y de ahí a la forma de palabra clave, que «null» también cumple (minúsculas, sin guion): los dos caminos del `catch` de abajo devuelven `null` igual.
  if (texto === null) return null;
  try {
    const url = new URL(texto);
    return acotar(`${url.origin}${url.pathname}`);
  } catch {
    return FORMA_DE_PALABRA_CLAVE_DE_BLOQUEO.test(texto) ? texto : null;
  }
};

function comoObjeto(valor: unknown): Record<string, unknown> | null {
  // Stryker disable next-line ConditionalExpression: mutante equivalente: `typeof null` ya es «object»; sin la guarda `!== null`, el `null` que llega se devuelve él mismo, que es el mismo valor que el `null` explícito de abajo.
  if (typeof valor === "object" && valor !== null) return valor as Record<string, unknown>;
  return null;
}

/** El formato viejo de `report-uri`: `{ "csp-report": { "document-uri": ..., ... } }`. */
function reporteLegado(valor: unknown): ReporteCsp | null {
  const reporte = comoObjeto(valor);
  if (reporte === null) return null;
  return {
    documentUri: comoUrlSegura(reporte["document-uri"]),
    violatedDirective: comoCampoAcotado(reporte["violated-directive"]),
    effectiveDirective: comoCampoAcotado(reporte["effective-directive"]),
    blockedUri: comoUrlSegura(reporte["blocked-uri"]),
  };
}

/** Un elemento de la Reporting API (`report-to`): `{ type: "csp-violation", body: { documentURL, ... } }`. */
function reporteDeLaApiDeReportes(valor: unknown): ReporteCsp | null {
  const elemento = comoObjeto(valor);
  if (elemento === null || elemento["type"] !== "csp-violation") return null;
  const cuerpo = comoObjeto(elemento["body"]);
  if (cuerpo === null) return null;
  return {
    documentUri: comoUrlSegura(cuerpo["documentURL"]),
    violatedDirective: null,
    effectiveDirective: comoCampoAcotado(cuerpo["effectiveDirective"]),
    blockedUri: comoUrlSegura(cuerpo["blockedURL"]),
  };
}

/**
 * Los reportes de violación de la CSP que trae un cuerpo (puro: nada de red ni de registro). Acepta las dos formas
 * que manda un navegador real: un arreglo de la Reporting API (`report-to`, puede traer otros tipos de reporte
 * mezclados; se queda solo con `csp-violation`) o el objeto único de `report-uri` (`{ "csp-report": {...} }`). Lo
 * que no tiene esa forma mínima no es un reporte: se descarta sin lanzar (nace cerrado).
 */
export function reportesCspDe(cuerpo: unknown): readonly ReporteCsp[] {
  if (Array.isArray(cuerpo)) {
    return cuerpo
      .map(reporteDeLaApiDeReportes)
      .filter((reporte): reporte is ReporteCsp => reporte !== null);
  }
  const objeto = comoObjeto(cuerpo);
  if (objeto === null || !("csp-report" in objeto)) return [];
  const reporte = reporteLegado(objeto["csp-report"]);
  return reporte === null ? [] : [reporte];
}

/**
 * Tope de bytes que se lee del cuerpo. Es un endpoint PÚBLICO, sin sesión ni límite de pedidos: nada impide que
 * alguien mande un cuerpo enorme. Un reporte real (aun con varios adentro) pesa unos pocos KB; 64 KiB es
 * generoso y barato de verificar sin leer de más.
 */
const TOPE_DE_BYTES_DEL_CUERPO = 64 * 1024;

/** Tope de reportes que se registran por pedido: un arreglo con miles de elementos no puede volcar miles de líneas al registro. */
const TOPE_DE_REPORTES_POR_PEDIDO = 20;

/**
 * El texto del cuerpo, cortando apenas se pasa `tope` bytes (`null` en ese caso: ni se termina de leer ni se
 * parsea). Mira primero `Content-Length` para no arrancar a leer un cuerpo que ya se declara de más; si no
 * viene o miente, el tope real lo pone ir contando lo leído.
 */
async function textoDelCuerpoAcotado(pedido: Request, tope: number): Promise<string | null> {
  const declarado = Number(pedido.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > tope) return null;
  const cuerpo = pedido.body;
  // Stryker disable next-line ConditionalExpression,StringLiteral: mutante equivalente, de las dos formas: sin la guarda, `null.getReader()` lanza; cambiado el texto que devuelve, `JSON.parse` de ese texto lanza (no es JSON válido). Las dos las atrapa el `catch` de `atenderReporteDeCsp`, que deja el mismo 204 sin registro.
  if (cuerpo === null) return "";
  // El tipo de `ReadableStreamDefaultReader` del lib de Node no lleva el genérico: se lo fija a mano.
  const lector: ReadableStreamDefaultReader<Uint8Array> = cuerpo.getReader();
  try {
    const trozos: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.length;
      if (total > tope) return null;
      trozos.push(value);
    }
    const unico = new Uint8Array(total);
    let corrido = 0;
    for (const trozo of trozos) {
      unico.set(trozo, corrido);
      corrido += trozo.length;
    }
    return new TextDecoder().decode(unico);
  } finally {
    await lector.cancel().catch(() => undefined);
  }
}

export type DependenciasDelReporteDeCsp = Readonly<{
  /** Un registro por violación, nivel warning: nunca una respuesta, nunca cookies ni datos de otro pedido. */
  registrar: (detalle: string) => void;
}>;

/**
 * El endpoint público de `report-to`/`report-uri` (lista cerrada `RUTAS_DE_SISTEMA`: responde en cualquier host,
 * sin sesión). Siempre 204 sin cuerpo, como pide el estándar: un cuerpo mal formado, vacío, demasiado grande o
 * de otro tipo de reporte no rompe nada, simplemente no deja nada en el registro. Nunca lanza: ni un cuerpo que
 * no es JSON, ni uno que se corta a mitad de camino, ni un registro que falla, le cambian la respuesta al
 * navegador.
 */
export async function atenderReporteDeCsp(
  pedido: Request,
  dependencias: DependenciasDelReporteDeCsp,
): Promise<Response> {
  let cuerpo: unknown;
  try {
    const texto = await textoDelCuerpoAcotado(pedido, TOPE_DE_BYTES_DEL_CUERPO);
    // Stryker disable next-line ConditionalExpression: mutante equivalente: `JSON.parse(null)` da `null` (coerce a la cadena «null», JSON válido), así que forzar siempre el `else` da el mismo resultado que la rama de arriba cuando `texto` es `null`.
    cuerpo = texto === null ? null : JSON.parse(texto);
    // Stryker disable next-line BlockStatement: mutante equivalente: sin esta asignación, `cuerpo` queda `undefined` (nunca se le asignó nada); `reportesCspDe(undefined)` da `[]`, igual que con `null` (ninguno de los dos es un arreglo ni un objeto con `csp-report`).
  } catch {
    cuerpo = null;
  }
  const reportes = reportesCspDe(cuerpo);
  const registrar = (detalle: string): void => {
    try {
      dependencias.registrar(detalle);
    } catch {
      // Un registro que falla no puede tapar la respuesta.
    }
  };
  for (const reporte of reportes.slice(0, TOPE_DE_REPORTES_POR_PEDIDO)) {
    registrar(`[reporte-csp] ${JSON.stringify(reporte)}`);
  }
  if (reportes.length > TOPE_DE_REPORTES_POR_PEDIDO) {
    registrar(`[reporte-csp] descartados: ${reportes.length - TOPE_DE_REPORTES_POR_PEDIDO}`);
  }
  return new Response(null, { status: 204, headers: SIN_CACHE });
}
