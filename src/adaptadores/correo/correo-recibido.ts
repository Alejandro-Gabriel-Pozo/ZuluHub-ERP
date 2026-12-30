import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";

/**
 * El CORREO RECIBIDO que informa Resend (tramo 4, C4). El webhook `email.received` trae solo METADATOS: el contenido se pide aparte con `GET https://api.resend.com/emails/receiving/{email_id}` y `Authorization: Bearer <clave>` (documentación pública de Resend; la forma
 * real se verificó con un correo de muestra del dueño del 16/12/2026). Todo lo que viene de afuera es no confiable: acá solo se EXTRAE, de forma tolerante, lo que necesita la recepción; la limpieza fina (remitente, asunto, cuerpo) la hace la ingesta (C3).
 *  · `de`: tal como vino (dirección sola o «Nombre <dirección>»). `para`: las direcciones de `to` y de `cc` (la respuesta puede venir con el token en copia), reducidas a la dirección entre `<…>` si trae nombre.
 *  · `cuerpo`: SOLO `text` (puede ser `null`); el HTML no se usa nunca.
 *  · `recibidaEn`: `created_at` leído sin depender de la forma exacta (`2026-12-16 15:24:08.705633+00`, ISO con `T`, con `Z` o con desfase); si no se entiende, `null` y la recepción usa la hora del servidor.
 *  · `encabezadosDeAutenticacion`: los valores de `headers["authentication-results"]` (el objeto `authentication` de la documentación NO viene en el correo real). Se acepta texto o lista de textos y cualquier mayúscula en el nombre del encabezado.
 * La lectura falla cerrado: lo que no se entiende es `ILEGIBLE`; un 404 es `NO_ENCONTRADO` (definitivo: reintentar no lo crea); todo lo demás (red, tiempo agotado, 401/403, 429, 5xx, cuerpo que pasa el tope) es `NO_DISPONIBLE` y se reintenta (el webhook contesta 5xx
 * y Resend repite; repetir es seguro por la idempotencia de la ingesta). El motivo nunca incluye la credencial ni el contenido. Tope de la respuesta: 10 MB.
 * Chequeo: `correo-recibido.test.ts`.
 */
export type DatosDelCorreoRecibido = Readonly<{
  de: string;
  para: readonly string[];
  asunto: string | null;
  cuerpo: string | null;
  recibidaEn: Date | null;
  encabezadosDeAutenticacion: readonly string[];
}>;

export type ErrorDeLecturaDelCorreo = "NO_ENCONTRADO" | "NO_DISPONIBLE" | "ILEGIBLE";

export type LectorDeCorreoRecibido = Readonly<{
  leer(emailId: string): Promise<Resultado<DatosDelCorreoRecibido, ErrorDeLecturaDelCorreo>>;
}>;

export const TOPE_DE_LA_RESPUESTA_EN_BYTES = 10 * 1024 * 1024;
const URL_DE_LA_API = "https://api.resend.com/emails/receiving/";
const TIEMPO_MAXIMO_EN_MS = 10_000;
const LARGO_MAXIMO_DEL_ID = 100; // fuente-unica: ajeno — el largo del id de un correo en Resend (un UUID), no el de ningún dato propio
const MAXIMO_DE_DIRECCIONES = 50; // fuente-unica: ajeno — tope de direcciones leídas de un correo de afuera, no el límite de ningún dato
const MAXIMO_DE_ENCABEZADOS = 20; // fuente-unica: ajeno — tope de encabezados leídos de un correo de afuera, no el límite de ningún dato
const NOMBRE_DEL_ENCABEZADO = "authentication-results";

const CODIGO_0 = 0x30;
const CODIGO_9 = 0x39;
const CODIGO_A_MAYUSCULA = 0x41;
const CODIGO_Z_MAYUSCULA = 0x5a;
const CODIGO_A = 0x61;
const CODIGO_Z = 0x7a;
const esCaracterDelId = (caracter: string): boolean => {
  const punto = caracter.codePointAt(0) ?? 0;
  return (
    (punto >= CODIGO_0 && punto <= CODIGO_9) ||
    (punto >= CODIGO_A_MAYUSCULA && punto <= CODIGO_Z_MAYUSCULA) ||
    (punto >= CODIGO_A && punto <= CODIGO_Z) ||
    caracter === "-" ||
    caracter === "_"
  );
};

/** ¿Sirve como id de correo para armar la dirección del pedido? Letras, dígitos, `-` y `_`, de 1 a 100 (los de Resend son UUID). */
export const esIdDeCorreoDeResend = (texto: string): boolean =>
  texto.length > 0 &&
  texto.length <= LARGO_MAXIMO_DEL_ID &&
  Array.from(texto).every(esCaracterDelId);

const FECHA =
  // fuente-unica: ajeno — hasta 9 dígitos de fracción de segundo en una fecha de afuera, no el largo de ningún dato propio
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/u;
const MINUTOS_POR_HORA = 60;
const MILISEGUNDOS_POR_MINUTO = 60_000;

/** `created_at` de Resend → fecha, o `null` si no se entiende. Sin desfase se lee como UTC (Postgres lo informa en UTC). */
export function fechaDeResend(texto: string): Date | null {
  const partes = FECHA.exec(texto.trim());
  if (partes === null) return null;
  const [, anio, mes, dia, hora, minuto, segundo, fraccion, desfase] = partes;
  const milisegundos = Number(`${fraccion ?? ""}000`.slice(0, 3));
  const marca = Date.UTC(
    Number(anio),
    Number(mes) - 1,
    Number(dia),
    Number(hora),
    Number(minuto),
    Number(segundo),
    milisegundos,
  );
  let minutosDeDesfase = 0;
  if (desfase !== undefined && desfase !== "Z") {
    const signo = desfase.startsWith("-") ? -1 : 1;
    const digitos = desfase.slice(1).split(":").join("");
    const horasDeDesfase = Number(digitos.slice(0, 2));
    const minutosDelDesfase = digitos.length > 2 ? Number(digitos.slice(2, 4)) : 0;
    minutosDeDesfase = signo * (horasDeDesfase * MINUTOS_POR_HORA + minutosDelDesfase);
  }
  const fecha = new Date(marca - minutosDeDesfase * MILISEGUNDOS_POR_MINUTO);
  const reconstruida = new Date(marca);
  // Una fecha imposible (31 de febrero) se corrige sola en `Date.UTC`: si el día no coincide, no se entendió.
  return Number.isNaN(fecha.getTime()) || reconstruida.getUTCDate() !== Number(dia) ? null : fecha;
}

const comoTexto = (valor: unknown): string | null => (typeof valor === "string" ? valor : null);

/** La dirección entre `<…>` si el texto trae nombre; si no, el texto sin blancos. */
function direccionDe(texto: string): string {
  const trasLaUltimaApertura = (texto.split("<").at(-1) ?? "").split(">");
  const hayApertura = texto.split("<").length > 1;
  return hayApertura && trasLaUltimaApertura.length > 1
    ? trasLaUltimaApertura.slice(0, -1).join(">").trim()
    : texto.trim();
}

function direccionesDe(valor: unknown): string[] {
  const lista = Array.isArray(valor) ? valor : typeof valor === "string" ? [valor] : [];
  return lista
    .map(comoTexto)
    .filter((t): t is string => t !== null)
    .slice(0, MAXIMO_DE_DIRECCIONES)
    .map(direccionDe);
}

function encabezadosDeAutenticacionDe(valor: unknown): string[] {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return [];
  const resultados: string[] = [];
  for (const [nombre, contenido] of Object.entries(valor)) {
    if (nombre.toLowerCase() !== NOMBRE_DEL_ENCABEZADO) continue;
    const textos = Array.isArray(contenido) ? contenido : [contenido];
    for (const texto of textos) {
      const t = comoTexto(texto);
      if (t !== null) resultados.push(t);
    }
  }
  return resultados.slice(0, MAXIMO_DE_ENCABEZADOS);
}

export function interpretarElCorreoRecibido(
  cuerpo: unknown,
): Resultado<DatosDelCorreoRecibido, "ILEGIBLE"> {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo))
    return err("ILEGIBLE");
  const campos = cuerpo as Record<string, unknown>;
  const de = comoTexto(campos.from);
  if (de === null || de.trim() === "") return err("ILEGIBLE");
  const creado = comoTexto(campos.created_at);
  return ok({
    de,
    para: [...direccionesDe(campos.to), ...direccionesDe(campos.cc)],
    asunto: comoTexto(campos.subject),
    cuerpo: comoTexto(campos.text),
    recibidaEn: creado === null ? null : fechaDeResend(creado),
    encabezadosDeAutenticacion: encabezadosDeAutenticacionDe(campos.headers),
  });
}

export type OpcionesDelLectorDeCorreoRecibido = Readonly<{
  claveDeApi: string;
  /** Por defecto, el `fetch` global. */
  fetch?: typeof fetch;
  urlDeLaApi?: string;
  tiempoMaximoEnMs?: number;
}>;

/** Lee la respuesta hasta el tope de bytes; `null` si lo pasa (no se sigue leyendo). */
export async function leerConTope(respuesta: Response, tope: number): Promise<string | null> {
  const declarado = Number(respuesta.headers.get("content-length") ?? "0");
  if (declarado > tope) return null;
  if (respuesta.body === null) return "";
  const lector = respuesta.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > tope) {
      await lector.cancel();
      return null;
    }
    partes.push(value);
  }
  return Buffer.concat(partes).toString("utf8");
}

export function crearLectorDeCorreoRecibido(
  opciones: OpcionesDelLectorDeCorreoRecibido,
): LectorDeCorreoRecibido {
  if (opciones.claveDeApi.trim() === "") {
    throw new RangeError("crearLectorDeCorreoRecibido: falta la clave de la API");
  }
  const llamar = opciones.fetch ?? globalThis.fetch;
  const urlDeLaApi = opciones.urlDeLaApi ?? URL_DE_LA_API;
  const tiempoMaximo = opciones.tiempoMaximoEnMs ?? TIEMPO_MAXIMO_EN_MS;
  return {
    async leer(emailId) {
      if (!esIdDeCorreoDeResend(emailId)) return err("ILEGIBLE");
      let respuesta: Response;
      try {
        respuesta = await llamar(`${urlDeLaApi}${emailId}`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${opciones.claveDeApi}`,
            Accept: "application/json",
            "User-Agent": "pedernal-erp",
          },
          signal: AbortSignal.timeout(tiempoMaximo),
        });
      } catch {
        return err("NO_DISPONIBLE");
      }
      if (respuesta.status === 404) return err("NO_ENCONTRADO");
      if (!respuesta.ok) return err("NO_DISPONIBLE");
      let texto: string | null;
      try {
        texto = await leerConTope(respuesta, TOPE_DE_LA_RESPUESTA_EN_BYTES);
      } catch {
        return err("NO_DISPONIBLE");
      }
      if (texto === null) return err("ILEGIBLE");
      let json: unknown;
      try {
        json = JSON.parse(texto);
      } catch {
        return err("ILEGIBLE");
      }
      return interpretarElCorreoRecibido(json);
    },
  };
}
