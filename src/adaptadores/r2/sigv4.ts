import { createHash, createHmac } from "node:crypto";

/**
 * Firma AWS Signature Version 4 para el almacén de archivos S3-compatible (Cloudflare R2), con `node:crypto` y sin librerías.
 * Dos usos: una URL PREFIRMADA (el navegador sube o baja un archivo sin credenciales: `firmarUrl`) y una solicitud firmada por
 * cabeceras (el servidor mira o copia un objeto: `firmarCabeceras`). Pura: la hora entra por parámetro (nada lee el reloj acá).
 *
 * Contrato (de la documentación pública de AWS SigV4 y de R2, `developers.cloudflare.com/r2/api/s3/presigned-urls`; el vector
 * de prueba de AWS vive en `sigv4.test.ts`): región `auto` y servicio `s3` en R2; la ruta no se codifica dos veces (regla de S3);
 * una URL prefirmada vale de 1 segundo a 7 días; con URL prefirmada el cuerpo va como `UNSIGNED-PAYLOAD`.
 * No decide QUÉ se firma: lo decide el almacén (`almacen-r2.ts`). Falla cerrado ante un parámetro fuera de forma (`RangeError`).
 */
export type CredencialesDeAlmacen = Readonly<{
  accessKeyId: string;
  /** Secreto: nunca se registra ni se devuelve. */
  secretAccessKey: string;
}>;

export type MetodoFirmable = "GET" | "PUT" | "HEAD";

export type SolicitudAFirmar = Readonly<{
  metodo: MetodoFirmable;
  /** Solo el nombre de host (`cuenta.r2.cloudflarestorage.com`), en minúsculas. */
  host: string;
  /** Ruta SIN codificar, que empieza con `/` (`/bucket/archivos/<id>`). */
  ruta: string;
  /** Parámetros de la consulta, sin codificar. */
  consulta?: Readonly<Record<string, string>>;
  /** Cabeceras que entran a la firma (sin `host`, que se suma sola). Nombres en minúsculas. */
  cabeceras?: Readonly<Record<string, string>>;
  credenciales: CredencialesDeAlmacen;
  region: string;
  servicio: string;
  ahora: Date;
}>;

export const HASH_DE_CUERPO_VACIO = createHash("sha256").update("").digest("hex");
export const CUERPO_SIN_FIRMAR = "UNSIGNED-PAYLOAD";
export const MAXIMO_DE_VIGENCIA_EN_SEGUNDOS = 604_800;

const ALGORITMO = "AWS4-HMAC-SHA256";
const HOST_VALIDO = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;
const NOMBRE_DE_CABECERA_VALIDO = /^[a-z0-9-]+$/;
const ALCANCE_VALIDO = /^[a-z0-9-]+$/;

/** Codificación de URI de AWS: solo `A-Z a-z 0-9 - _ . ~` quedan; el resto va en `%XX` con mayúsculas. `/` queda si se pide. */
export function codificarComponente(texto: string, conservarBarra: boolean): string {
  let salida = "";
  for (const byte of Buffer.from(texto, "utf8")) {
    const c = String.fromCharCode(byte);
    salida +=
      /[A-Za-z0-9\-_.~]/.test(c) || (conservarBarra && c === "/")
        ? c
        : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return salida;
}

function hmac(clave: Buffer | string, dato: string): Buffer {
  return createHmac("sha256", clave).update(dato, "utf8").digest();
}

function sha256Hex(texto: string): string {
  return createHash("sha256").update(texto, "utf8").digest("hex");
}

function fechas(ahora: Date): { fechaYHora: string; fecha: string } {
  if (Number.isNaN(ahora.getTime())) throw new RangeError("firma: la hora no es válida");
  const fechaYHora = ahora
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  return { fechaYHora, fecha: fechaYHora.slice(0, 8) };
}

function validar(s: SolicitudAFirmar): void {
  if (!HOST_VALIDO.test(s.host)) throw new RangeError("firma: el host no es válido");
  if (
    !s.ruta.startsWith("/") ||
    s.ruta.includes("//") ||
    s.ruta.split("/").some((p) => p === "..")
  ) {
    throw new RangeError("firma: la ruta no es válida");
  }
  if (!ALCANCE_VALIDO.test(s.region) || !ALCANCE_VALIDO.test(s.servicio)) {
    throw new RangeError("firma: región o servicio inválidos");
  }
  if (s.credenciales.accessKeyId.trim() === "" || s.credenciales.secretAccessKey.trim() === "") {
    throw new RangeError("firma: faltan las credenciales");
  }
  for (const nombre of Object.keys(s.cabeceras ?? {})) {
    if (!NOMBRE_DE_CABECERA_VALIDO.test(nombre) || nombre === "host") {
      throw new RangeError("firma: nombre de cabecera inválido");
    }
  }
}

function consultaCanonica(consulta: Readonly<Record<string, string>>): string {
  return Object.entries(consulta)
    .map(([k, v]) => [codificarComponente(k, false), codificarComponente(v, false)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}

function cabecerasCanonicas(
  s: SolicitudAFirmar,
  extra: Readonly<Record<string, string>>,
): { canonicas: string; firmadas: string } {
  const todas: Record<string, string> = { host: s.host, ...(s.cabeceras ?? {}), ...extra };
  const nombres = Object.keys(todas).sort();
  return {
    canonicas: nombres
      .map((n) => `${n}:${(todas[n] ?? "").trim().replace(/\s+/g, " ")}\n`)
      .join(""),
    firmadas: nombres.join(";"),
  };
}

function firmar(s: SolicitudAFirmar, canonica: string, fechaYHora: string, fecha: string): string {
  const alcance = `${fecha}/${s.region}/${s.servicio}/aws4_request`;
  const paraFirmar = [ALGORITMO, fechaYHora, alcance, sha256Hex(canonica)].join("\n");
  const claveDeFirma = hmac(
    hmac(hmac(hmac(`AWS4${s.credenciales.secretAccessKey}`, fecha), s.region), s.servicio),
    "aws4_request",
  );
  return createHmac("sha256", claveDeFirma).update(paraFirmar, "utf8").digest("hex");
}

/** URL prefirmada: vale `vigenciaEnSegundos` desde `ahora`. Quien la tenga hace ESA operación con ESAS cabeceras y nada más. */
export function firmarUrl(s: SolicitudAFirmar & Readonly<{ vigenciaEnSegundos: number }>): string {
  validar(s);
  if (
    !Number.isInteger(s.vigenciaEnSegundos) ||
    s.vigenciaEnSegundos < 1 ||
    s.vigenciaEnSegundos > MAXIMO_DE_VIGENCIA_EN_SEGUNDOS
  ) {
    throw new RangeError("firma: la vigencia va de 1 segundo a 7 días");
  }
  const { fechaYHora, fecha } = fechas(s.ahora);
  const { canonicas, firmadas } = cabecerasCanonicas(s, {});
  const consulta = {
    ...(s.consulta ?? {}),
    "X-Amz-Algorithm": ALGORITMO,
    "X-Amz-Credential": `${s.credenciales.accessKeyId}/${fecha}/${s.region}/${s.servicio}/aws4_request`,
    "X-Amz-Date": fechaYHora,
    "X-Amz-Expires": String(s.vigenciaEnSegundos),
    "X-Amz-SignedHeaders": firmadas,
  };
  const rutaCodificada = codificarComponente(s.ruta, true);
  const canonica = [
    s.metodo,
    rutaCodificada,
    consultaCanonica(consulta),
    canonicas,
    firmadas,
    CUERPO_SIN_FIRMAR,
  ].join("\n");
  const firma = firmar(s, canonica, fechaYHora, fecha);
  return `https://${s.host}${rutaCodificada}?${consultaCanonica(consulta)}&X-Amz-Signature=${firma}`;
}

/** Cabeceras para una llamada que hace el servidor: devuelve las que hay que mandar (las firmadas, `x-amz-date`, `x-amz-content-sha256` y `authorization`). */
export function firmarCabeceras(
  s: SolicitudAFirmar & Readonly<{ hashDelCuerpo: string }>,
): Record<string, string> {
  validar(s);
  if (!/^[0-9a-f]{64}$/.test(s.hashDelCuerpo))
    throw new RangeError("firma: el hash del cuerpo no es válido");
  const { fechaYHora, fecha } = fechas(s.ahora);
  const extra = { "x-amz-content-sha256": s.hashDelCuerpo, "x-amz-date": fechaYHora };
  const { canonicas, firmadas } = cabecerasCanonicas(s, extra);
  const canonica = [
    s.metodo,
    codificarComponente(s.ruta, true),
    consultaCanonica(s.consulta ?? {}),
    canonicas,
    firmadas,
    s.hashDelCuerpo,
  ].join("\n");
  const firma = firmar(s, canonica, fechaYHora, fecha);
  return {
    ...(s.cabeceras ?? {}),
    ...extra,
    authorization: `${ALGORITMO} Credential=${s.credenciales.accessKeyId}/${fecha}/${s.region}/${s.servicio}/aws4_request, SignedHeaders=${firmadas}, Signature=${firma}`,
  };
}
