import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { direccionDeDestinatarioDesdeTexto } from "./destinatario-de-pedidos";

/**
 * LO QUE LLEGA POR CORREO EN RESPUESTA A UN PEDIDO DE PAGO (tramo 4, C3; 0206). Todo lo que viene de afuera es no confiable y se NORMALIZA acá, ANTES de insertar: un correo con un asunto raro, un remitente con nombre o un cuerpo con controles no
 * puede hacer fallar el INSERT (el proveedor reintentaría el webhook para siempre). Cada regla repite lo PERMITIDO por el CHECK de `respuesta_de_pedido` (0206): una prueba de integración las compara. Funciones puras: sin reloj, azar ni red.
 *  · `tokenDeLaDireccionDeRespuesta`: de `p-<token>@<dominio>` saca el token (32 hex); cualquier otra forma o dominio es `null` (sin pedido al que asignarlo). Es la misma forma que arma `enviar-correo-del-pedido.ts`.
 *  · `idDelCorreoDesdeTexto`: el `email_id` de Resend (la clave de idempotencia). NO el Message-ID RFC (`<…@…>`): solo letras, dígitos y `_ . : -`, hasta 200.
 *  · `remitenteDesdeCabecera`: solo la dirección (sin «Nombre <…>»), recortada y en minúsculas, con la regla del destinatario (una regla, un lugar). Si no hay dirección válida, no se guarda.
 *  · `asuntoRecibido` / `cuerpoRecibido`: lo no permitido se QUITA (no se rechaza el correo), se recorta al máximo y vacío es `null`. El cuerpo se muestra siempre como texto, nunca como HTML.
 */
export const LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO = 300;
export const LARGO_MAXIMO_DEL_CUERPO_RECIBIDO = 20000;
const LARGO_MAXIMO_DEL_ID_DEL_CORREO = 200;

const FORMA_DEL_ID = /^[A-Za-z0-9_.:-]+$/;
const FORMA_DEL_TOKEN = /^[0-9a-f]{32}$/;
const PREFIJO_DEL_TOKEN = "p-";
const ARROBA = "@";
const DIRECCION_ENTRE_ANGULOS = /<([^<>]*)>$/u;

export function tokenDeLaDireccionDeRespuesta(direccion: string, dominio: string): string | null {
  const partes = direccion.trim().toLowerCase().split(ARROBA);
  const [local, dominioDeLaDireccion] = partes;
  if (
    dominio === "" ||
    partes.length !== 2 ||
    local === undefined ||
    dominioDeLaDireccion !== dominio.toLowerCase()
  )
    return null;
  if (!local.startsWith(PREFIJO_DEL_TOKEN)) return null;
  const token = local.slice(PREFIJO_DEL_TOKEN.length);
  return FORMA_DEL_TOKEN.test(token) ? token : null;
}

export function idDelCorreoDesdeTexto(texto: string): Resultado<string, "ID_DEL_CORREO_INVALIDO"> {
  return texto.length <= LARGO_MAXIMO_DEL_ID_DEL_CORREO && FORMA_DEL_ID.test(texto)
    ? ok(texto)
    : err("ID_DEL_CORREO_INVALIDO");
}

/** «Nombre <a@b.c>» o «a@b.c»: la dirección sola, en minúsculas. */
export function remitenteDesdeCabecera(texto: string): Resultado<string, "REMITENTE_INVALIDO"> {
  const r = direccionDeDestinatarioDesdeTexto(
    DIRECCION_ENTRE_ANGULOS.exec(texto.trim())?.[1] ?? texto,
  );
  return r.ok ? r : err("REMITENTE_INVALIDO");
}

// Lo permitido del asunto: la lista de `texto_de_catalogo_valido` (0043): el primer carácter no puede ser `+` ni `-`; el resto sí.
const PERMITIDOS_DEL_ASUNTO = `A-Za-zÀ-ÖØ-öø-ÿŠšŒœŽžŸ0-9 .,&/()°:;"#ºª’“”–—«»®™¿¡?!%$'`;
const FUERA_DEL_ASUNTO = new RegExp(`[^${PERMITIDOS_DEL_ASUNTO}+ -]`, "gu");
const INICIO_NO_PERMITIDO = /^[ +-]+/u;

export function asuntoRecibido(texto: string | null): string | null {
  if (texto === null) return null;
  const sinInicioProhibido = texto
    .replace(FUERA_DEL_ASUNTO, " ")
    .replace(/ {2,}/gu, " ")
    .replace(INICIO_NO_PERMITIDO, "");
  const recortado = Array.from(sinInicioProhibido)
    .slice(0, LARGO_MAXIMO_DEL_ASUNTO_RECIBIDO)
    .join("")
    .trimEnd();
  return recortado === "" ? null : recortado;
}

// Lo permitido del cuerpo: tabulación, salto de línea, ASCII imprimible y todo desde U+00A0 (sin controles ni los C1).
const FUERA_DEL_CUERPO = /[^\t\n\u0020-\u007e\u00a0-\u{10ffff}]/gu;

export function cuerpoRecibido(texto: string | null): string | null {
  if (texto === null) return null;
  const sinLoNoPermitido = texto.replace(/\r\n?/gu, "\n").replace(FUERA_DEL_CUERPO, "").trim();
  const recortado = Array.from(sinLoNoPermitido)
    .slice(0, LARGO_MAXIMO_DEL_CUERPO_RECIBIDO)
    .join("");
  return recortado === "" ? null : recortado;
}
