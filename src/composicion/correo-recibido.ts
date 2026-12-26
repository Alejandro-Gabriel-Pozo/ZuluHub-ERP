import { randomBytes } from "node:crypto";
import { verificarLaFirmaDelWebhook } from "../adaptadores/correo/firma-de-webhook";
import type { LectorDeCorreoRecibido } from "../adaptadores/correo/correo-recibido";
import { esIdDeCorreoDeResend } from "../adaptadores/correo/correo-recibido";
import { textoDeExcepcionSegura } from "../adaptadores/trabajos/error-seguro";
import { autenticidadDeLaRespuesta } from "../modulos/compras/publico";
import { referenciaDeError } from "../plataforma/dominio/referencia";
import type { Resultado } from "../primitivas/resultado/resultado";
import type {
  CorreoRecibido,
  ErrorDeLaRecepcion,
  ResultadoDeLaRecepcion,
} from "./tipos-de-la-recepcion-de-correo";

/**
 * EL WEBHOOK DE LAS RESPUESTAS POR CORREO (tramo 4, C4): `POST /api/correo/recibido`. Lo llama Resend, sin sesión y desde cualquier lugar de Internet: la ÚNICA garantía de que el pedido es de Resend es la firma (C1). El orden es de lo más barato a lo más caro, y nada
 * que no esté firmado toca la base ni la API de Resend:
 *  1. Tope del pedido (1 MB): por `Content-Length` y, si no lo trae, contando lo leído. Pasarse es 413 sin leer el resto.
 *  2. Firma Svix (`verificarLaFirmaDelWebhook`): sin firma válida, 401 sin cuerpo y sin pista de por qué. Sin secreto configurado, 503 (el dueño lo ve en el registro y Resend repite cuando esté cargado).
 *  3. Cuentan `email.received` y, desde 0281, `email.bounced` (un mail nuestro que rebotó: se anota en su pedido); cualquier otro evento (o un cuerpo firmado que no se entiende) contesta 200 y no hace nada: reintentarlo no lo arregla.
 *  4. El contenido se pide a la API de Resend con el `email_id` (el webhook trae solo metadatos). 404 o ilegible: 200 y se descarta; cualquier otra falla (red, 5xx, tiempo): 503 y Resend repite.
 *  5. La AUTENTICIDAD (DMARC, DEC-COM-206) se calcula del `authentication-results` del servidor receptor configurado; sin servidor configurado o sin entender el dato es DESCONOCIDA (nunca confiable por omisión). Solo etiqueta: no cambia qué se guarda.
 *  6. La recepción (C3) busca el pedido por el token, descarta lo que no es nuestro o está cerrado y guarda lo demás con ON CONFLICT DO NOTHING. Una caída de la base es 503 (Resend repite; repetir es seguro por la idempotencia).
 * Toda respuesta: `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`, sin cookies y con un cuerpo fijo (`{"ok":true}`): nunca el contenido del correo, ni direcciones, ni el motivo. Al registro del servidor solo van códigos fijos y el id del correo, jamás el contenido,
 * las direcciones ni el secreto. Una excepción inesperada es 500 con una referencia `PD-…` (el detalle, ya filtrado de secretos, va al registro).
 * Previene: aceptar una respuesta inventada por un tercero, guardar o registrar el contenido de un correo ajeno, perder una respuesta por una caída de la base o de Resend, y que un pedido enorme agote la memoria. Chequeo: `correo-recibido.test.ts`.
 */
export const TOPE_DEL_PEDIDO_EN_BYTES = 1_048_576;
const TIPO_DE_EVENTO_RECIBIDO = "email.received";
/** 0281: el servidor de destino rechazó un mail que mandamos. Hay que tildarlo en el webhook de Resend. */
const TIPO_DE_EVENTO_REBOTADO = "email.bounced";

const SIN_CACHE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } as const;
const JSON_SIN_CACHE = { ...SIN_CACHE, "Content-Type": "application/json" } as const;

export type DependenciasDelCorreoRecibido = Readonly<{
  /** El secreto del webhook. Lanza si falta o no sirve (la ruta contesta 503). */
  secreto: () => string;
  lector: () => LectorDeCorreoRecibido;
  rebote: () => (
    aviso: Readonly<{ emailId: string; destinatario: string }>,
  ) => Promise<Resultado<null, "BASE_NO_DISPONIBLE">>;
  recibir: () => (
    correo: CorreoRecibido,
  ) => Promise<Resultado<ResultadoDeLaRecepcion, ErrorDeLaRecepcion>>;
  /** El identificador del servidor receptor (lo que va antes del primer `;` de `authentication-results`), o `null` si no está configurado. Nunca lanza. */
  servidorDeAutenticacion: () => string | null;
  ahora: () => Date;
  /** Registro del servidor: solo códigos fijos e ids. */
  registrar: (detalle: string) => void;
  /** Solo para las pruebas: el azar de la referencia. */
  azar?: () => Uint8Array;
}>;

const respuesta = (estado: number, cuerpo: string | null): Response =>
  new Response(cuerpo, {
    status: estado,
    headers: cuerpo === null ? SIN_CACHE : JSON_SIN_CACHE,
  });
const aceptado = (): Response => respuesta(200, '{"ok":true}');

/** El cuerpo como texto, o `null` si pasa el tope (se corta la lectura: no se sigue acumulando). */
async function leerElCuerpoConTope(pedido: Request): Promise<string | null> {
  const declarado = Number(pedido.headers.get("content-length"));
  if (declarado > TOPE_DEL_PEDIDO_EN_BYTES) return null;
  if (pedido.body === null) return "";
  const lector = pedido.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > TOPE_DEL_PEDIDO_EN_BYTES) {
      await lector.cancel();
      return null;
    }
    partes.push(value);
  }
  return Buffer.concat(partes).toString("utf8");
}

type Evento = Readonly<{ emailId: string; destinatario: string | null }> | "OTRO_EVENTO" | null;

/** El `email_id` de un evento `email.received` o `email.bounced` (con su destinatario), `OTRO_EVENTO` si es de otro tipo, o `null` si no se entiende. */
function emailIdDelEvento(cuerpo: string): Evento {
  let evento: unknown;
  try {
    evento = JSON.parse(cuerpo);
    // Stryker disable next-line BlockStatement: sin este retorno el valor queda `undefined` y la desestructuración siguiente lo trata igual que un `null` (equivalente).
  } catch {
    return null;
  }
  if (evento === null || evento === undefined) return null;
  const { type, data } = evento as { type?: unknown; data?: unknown };
  if (type !== TIPO_DE_EVENTO_RECIBIDO && type !== TIPO_DE_EVENTO_REBOTADO) return "OTRO_EVENTO";
  if (typeof data !== "object" || data === null) return null;
  const { email_id: id, to } = data as { email_id?: unknown; to?: unknown };
  if (typeof id !== "string" || !esIdDeCorreoDeResend(id)) return null;
  if (type === TIPO_DE_EVENTO_RECIBIDO) return { emailId: id, destinatario: null };
  // Un aviso de rebote trae UN destinatario (el que rechazó el mail).
  const destinatario: unknown = Array.isArray(to) ? to[0] : to;
  return typeof destinatario === "string" ? { emailId: id, destinatario } : null;
}

export async function atenderCorreoRecibido(
  pedido: Request,
  d: DependenciasDelCorreoRecibido,
): Promise<Response> {
  const registrar = (detalle: string): void => {
    try {
      d.registrar(detalle);
    } catch {
      // Un registro que falla no cambia la respuesta.
    }
  };
  const cuerpo = await leerElCuerpoConTope(pedido).catch(() => null);
  if (cuerpo === null) return respuesta(413, null);
  let secreto: string;
  try {
    secreto = d.secreto();
  } catch (error) {
    registrar(
      `[correo-recibido] sin secreto utilizable (${error instanceof Error ? error.name : "falla"})`,
    );
    return respuesta(503, null);
  }
  const firma = verificarLaFirmaDelWebhook(
    {
      id: pedido.headers.get("svix-id"),
      marcaDeTiempo: pedido.headers.get("svix-timestamp"),
      firmas: pedido.headers.get("svix-signature"),
      cuerpo,
    },
    secreto,
    d.ahora(),
  );
  if (!firma.ok) {
    if (firma.error === "SECRETO_INVALIDO") {
      registrar("[correo-recibido] el secreto del webhook no tiene la forma esperada");
      return respuesta(503, null);
    }
    return respuesta(401, null);
  }
  const evento = emailIdDelEvento(cuerpo);
  if (evento === "OTRO_EVENTO") return aceptado();
  if (evento === null) {
    registrar("[correo-recibido] evento firmado que no se entiende: se ignora");
    return aceptado();
  }
  const { emailId, destinatario } = evento;
  try {
    if (destinatario !== null) {
      const anotado = await d.rebote()({ emailId, destinatario });
      if (anotado.ok) return aceptado();
      registrar(
        `[correo-recibido] la base no estaba disponible para el rebote ${emailId}: se reintenta`,
      );
      return respuesta(503, null);
    }
    const leido = await d.lector().leer(emailId);
    if (!leido.ok) {
      if (leido.error === "NO_DISPONIBLE") {
        registrar(`[correo-recibido] no se pudo leer el correo ${emailId}: se reintenta`);
        return respuesta(503, null);
      }
      registrar(`[correo-recibido] correo ${emailId} descartado: ${leido.error}`);
      return aceptado();
    }
    const datos = leido.valor;
    const hecho = await d.recibir()({
      emailId,
      para: datos.para,
      de: datos.de,
      asunto: datos.asunto,
      cuerpo: datos.cuerpo,
      autenticidad: autenticidadDeLaRespuesta(
        datos.encabezadosDeAutenticacion,
        d.servidorDeAutenticacion(),
      ),
      recibidaEn: datos.recibidaEn ?? d.ahora(),
    });
    if (!hecho.ok) {
      registrar(`[correo-recibido] la base no estaba disponible para ${emailId}: se reintenta`);
      return respuesta(503, null);
    }
    return aceptado();
  } catch (error) {
    const referencia = referenciaDeError((d.azar ?? (() => randomBytes(4)))());
    registrar(`${referencia} [correo-recibido] falla inesperada: ${textoDeExcepcionSegura(error)}`);
    return new Response(JSON.stringify({ codigo: "ERROR_INTERNO", referencia }), {
      status: 500,
      headers: JSON_SIN_CACHE,
    });
  }
}
