import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import type { AdjuntoAnunciado, LectorDeAdjuntosRecibidos } from "../../puertos/correo-recibido";
import { esIdDeCorreoDeResend, leerConTope } from "./correo-recibido";

/**
 * Los ADJUNTOS de un correo recibido, por la API de Resend (documentación pública, 25/12/2026): `GET /emails/receiving/{email_id}/attachments` da la lista con un `download_url` que vale 1 hora. Todo es no confiable:
 *  · La lista se lee hasta 1 MB y de cada adjunto solo se toma id, nombre, tamaño, si es incrustado (`content_disposition: inline`) y la dirección de descarga.
 *  · La descarga sale SOLO a `https` de un dominio de Resend (`.resend.app` o `.resend.com`), sin seguir redirecciones y con tope de bytes: la dirección viene de afuera y nunca puede llevar a otra parte.
 *  · 404 es definitivo (el correo ya no está); red, tiempo, 401/403, 429 y 5xx se reintentan. El motivo nunca incluye la clave ni el contenido.
 * Chequeo: `adjuntos-recibidos.test.ts`.
 */
const URL_DE_LA_API = "https://api.resend.com/emails/receiving/";
const DOMINIOS_DE_DESCARGA = [".resend.app", ".resend.com"] as const;
const TOPE_DE_LA_LISTA_EN_BYTES = 1_048_576;
const TIEMPO_DE_LA_LISTA_EN_MS = 10_000;
const TIEMPO_DE_LA_DESCARGA_EN_MS = 30_000;
const MAXIMO_EN_LA_LISTA = 100;
const FORMA_DEL_ID_DEL_ADJUNTO = /^[A-Za-z0-9_.:-]{1,200}$/; // fuente-unica: ajeno — el id de un adjunto en Resend (el CHECK de 0280)

export function esDireccionDeDescargaPermitida(texto: string): boolean {
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    DOMINIOS_DE_DESCARGA.some((d) => url.hostname.endsWith(d))
  );
}

function anunciado(valor: unknown): AdjuntoAnunciado | null {
  if (typeof valor !== "object" || valor === null) return null;
  const v = valor as Record<string, unknown>;
  if (typeof v.id !== "string" || !FORMA_DEL_ID_DEL_ADJUNTO.test(v.id)) return null;
  return {
    idExterno: v.id,
    nombre: typeof v.filename === "string" ? v.filename : null,
    tamanoAnunciado: typeof v.size === "number" && Number.isSafeInteger(v.size) ? v.size : null,
    incrustado: v.content_disposition === "inline",
    urlDeDescarga: typeof v.download_url === "string" ? v.download_url : "",
  };
}

export function crearLectorDeAdjuntosRecibidos(
  opciones: Readonly<{ claveDeApi: string; fetch?: typeof fetch; urlDeLaApi?: string }>,
): LectorDeAdjuntosRecibidos {
  if (opciones.claveDeApi.trim() === "") {
    throw new RangeError("crearLectorDeAdjuntosRecibidos: falta la clave de la API");
  }
  const llamar = opciones.fetch ?? globalThis.fetch;
  const urlDeLaApi = opciones.urlDeLaApi ?? URL_DE_LA_API;
  return {
    async listar(emailId) {
      if (!esIdDeCorreoDeResend(emailId)) return err("NO_ENCONTRADO");
      let texto: string | null;
      try {
        const respuesta = await llamar(
          `${urlDeLaApi}${emailId}/attachments?limit=${String(MAXIMO_EN_LA_LISTA)}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${opciones.claveDeApi}`,
              Accept: "application/json",
              "User-Agent": "pedernal-erp",
            },
            redirect: "error",
            signal: AbortSignal.timeout(TIEMPO_DE_LA_LISTA_EN_MS),
          },
        );
        if (respuesta.status === 404) return err("NO_ENCONTRADO");
        if (!respuesta.ok) return err("NO_DISPONIBLE");
        texto = await leerConTope(respuesta, TOPE_DE_LA_LISTA_EN_BYTES);
      } catch {
        return err("NO_DISPONIBLE");
      }
      let json: unknown;
      try {
        json = JSON.parse(texto ?? "");
      } catch {
        return err("NO_DISPONIBLE");
      }
      const datos = (json as { data?: unknown } | null)?.data;
      // Una forma que no se entiende NO es «sin adjuntos»: se reintenta y queda a la vista.
      if (!Array.isArray(datos)) return err("NO_DISPONIBLE");
      const lista = datos.map(anunciado);
      if (lista.some((a) => a === null)) return err("NO_DISPONIBLE");
      return ok(lista as AdjuntoAnunciado[]);
    },

    async bajar(
      adjunto,
      topeEnBytes,
    ): Promise<Resultado<Uint8Array, "DEMASIADO_GRANDE" | "NO_DISPONIBLE">> {
      if (!esDireccionDeDescargaPermitida(adjunto.urlDeDescarga)) return err("NO_DISPONIBLE");
      try {
        // Sin la clave de la API: la dirección ya lleva su firma.
        const respuesta = await llamar(adjunto.urlDeDescarga, {
          method: "GET",
          redirect: "error",
          signal: AbortSignal.timeout(TIEMPO_DE_LA_DESCARGA_EN_MS),
        });
        if (!respuesta.ok || respuesta.body === null) return err("NO_DISPONIBLE");
        const lector = respuesta.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
        const partes: Uint8Array[] = [];
        let total = 0;
        for (;;) {
          const { done, value } = await lector.read();
          if (done) break;
          total += value.byteLength;
          if (total > topeEnBytes) {
            await lector.cancel();
            return err("DEMASIADO_GRANDE");
          }
          partes.push(value);
        }
        return ok(new Uint8Array(Buffer.concat(partes)));
      } catch {
        return err("NO_DISPONIBLE");
      }
    },
  };
}
