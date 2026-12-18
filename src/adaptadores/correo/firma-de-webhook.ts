import { createHmac, timingSafeEqual } from "node:crypto";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";

/**
 * La firma de un webhook de Resend (esquema Svix): quien pide la ruta del webhook es cualquiera en Internet, y esto es lo único que separa a Resend de un tercero que quiera inventar una respuesta (tramo 4, C1). FUNCIÓN PURA: no lee
 * el entorno, no abre la red ni el reloj (la hora entra como dato) y el secreto no se registra ni sale en ningún error.
 *  · Qué se firma: `<svix-id>.<svix-timestamp>.<cuerpo EXACTO como llegó, sin reinterpretar>` con HMAC-SHA256; la clave es el secreto sin su prefijo `whsec_`, decodificado de base64. La cabecera `svix-signature` trae una o más firmas
 *    `v1,<base64>` separadas por espacio (durante una rotación del secreto vienen dos): alcanza con que UNA coincida. Las de otra versión (`v2`, …) se ignoran: nada que no se entienda autoriza.
 *  · Comparación en tiempo constante (`timingSafeEqual` de igual largo): ni el contenido ni el largo se filtran por cuánto tarda.
 *  · Repetición (replay): la marca de tiempo tiene que estar dentro de la tolerancia, hacia atrás y hacia adelante. Una entrega repetida DENTRO de la ventana no se frena acá: la frena la idempotencia de la ingesta (C3, por el id del mensaje).
 *  · Falla cerrado: cabecera ausente o mal formada, secreto vacío o con forma inválida, marca no numérica, firma que no coincide: nunca autoriza. El motivo es un código fijo, sin texto del pedido.
 * Previene: aceptar una respuesta falsa o repetida mucho después como si fuera de Resend. Chequeo: `firma-de-webhook.test.ts`.
 */
export type MotivoDeFirmaInvalida =
  | "SECRETO_INVALIDO"
  | "CABECERAS_AUSENTES"
  | "MARCA_DE_TIEMPO_INVALIDA"
  | "FUERA_DE_VENTANA"
  | "FIRMA_NO_COINCIDE";

export type PedidoFirmado = Readonly<{
  /** Cabecera `svix-id`. */
  id: string | null;
  /** Cabecera `svix-timestamp` (segundos desde 1970, texto). */
  marcaDeTiempo: string | null;
  /** Cabecera `svix-signature`. */
  firmas: string | null;
  /** El cuerpo tal como llegó (texto, sin parsear ni reserializar). */
  cuerpo: string;
}>;

const PREFIJO_DEL_SECRETO = "whsec_";
const VERSION = "v1";
/** Ventana de la marca de tiempo (el valor que recomienda Svix). */
export const TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS = 300;
const SOLO_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const SOLO_DIGITOS = /^[0-9]{1,12}$/;
const HUELLA_EN_BASE64 = /^[A-Za-z0-9+/]{43}=$/;

function claveDelSecreto(secreto: string): Buffer | null {
  if (!secreto.startsWith(PREFIJO_DEL_SECRETO)) return null;
  const cuerpo = secreto.slice(PREFIJO_DEL_SECRETO.length);
  if (!SOLO_BASE64.test(cuerpo)) return null;
  const clave = Buffer.from(cuerpo, "base64");
  return clave.length === 0 ? null : clave;
}

export function verificarLaFirmaDelWebhook(
  pedido: PedidoFirmado,
  secreto: string,
  ahora: Date,
): Resultado<null, MotivoDeFirmaInvalida> {
  const clave = claveDelSecreto(secreto);
  if (clave === null) return err("SECRETO_INVALIDO");
  if (pedido.id === null || pedido.id === "" || pedido.firmas === null || pedido.firmas === "")
    return err("CABECERAS_AUSENTES");
  const marcaDeTiempo = pedido.marcaDeTiempo ?? "";
  if (!SOLO_DIGITOS.test(marcaDeTiempo)) return err("MARCA_DE_TIEMPO_INVALIDA");
  const marca = Number(marcaDeTiempo);
  const diferencia = Math.abs(Math.floor(ahora.getTime() / 1000) - marca);
  if (diferencia > TOLERANCIA_DE_LA_MARCA_EN_SEGUNDOS) return err("FUERA_DE_VENTANA");
  const esperada = createHmac("sha256", clave)
    .update(`${pedido.id}.${marcaDeTiempo}.${pedido.cuerpo}`)
    .digest();
  const coincide = pedido.firmas.split(" ").some((candidata) => {
    const partes = candidata.split(",");
    if (partes.length !== 2 || partes[0] !== VERSION) return false;
    const huella = partes[1] ?? "";
    // La forma fija (43 caracteres y un `=`) son exactamente 32 bytes: el mismo largo que la esperada, que exige `timingSafeEqual`.
    if (!HUELLA_EN_BASE64.test(huella)) return false;
    return timingSafeEqual(Buffer.from(huella, "base64"), esperada);
  });
  return coincide ? ok(null) : err("FIRMA_NO_COINCIDE");
}
