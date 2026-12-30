import { ErrorDeConfiguracion } from "../adaptadores/postgres/errores";
import { normalizarHost } from "../modulos/marcas/publico";

/**
 * Configuración de la RECEPCIÓN de las respuestas por correo (tramo 4, C4). Acá solo viven los NOMBRES de las variables: los valores los carga el dueño en Vercel y no pasan nunca por el repositorio. Falla cerrado y los mensajes nombran la variable y el motivo,
 * nunca el valor. La clave de la API (`PEDERNAL_RESEND_API_KEY`) es la misma del envío: se declara en `configuracion.ts`.
 *  · `PEDERNAL_RESEND_WEBHOOK_SECRET`: el secreto con que Resend firma el webhook (esquema Svix, `whsec_…`). Su forma fina la valida `verificarLaFirmaDelWebhook`.
 *  · `PEDERNAL_DOMINIO_DE_RESPUESTAS`: el dominio donde llegan las respuestas (`p-<token>@<dominio>`): el mismo con que se arma el `Reply-To` del pedido.
 *  · `PEDERNAL_SERVIDOR_DE_AUTENTICACION`: el identificador del servidor receptor que escribe `authentication-results` (lo que va antes del primer `;`). Es OPCIONAL: sin él ninguna respuesta se marca confiable (DESCONOCIDA, falla cerrado).
 * Lo permitido de un nombre de servidor es lo de un host (`normalizarHost`, de las marcas): se normaliza a minúsculas.
 * Chequeo: `configuracion-de-recepcion.test.ts`.
 */
export const PEDERNAL_RESEND_WEBHOOK_SECRET = "PEDERNAL_RESEND_WEBHOOK_SECRET";
export const PEDERNAL_DOMINIO_DE_RESPUESTAS = "PEDERNAL_DOMINIO_DE_RESPUESTAS";
export const PEDERNAL_SERVIDOR_DE_AUTENTICACION = "PEDERNAL_SERVIDOR_DE_AUTENTICACION";
/**
 * OPCIONAL y solo para un despliegue de UNA empresa (su dominio de respuestas es exclusivo de ella): el id de la empresa que se queda con el correo que llega a ese dominio SIN dirección de pedido (dueño, 25/12/2026). Sin ella, o mal escrita, ese correo se
 * descarta como siempre (falla cerrado). NUNCA se pone en un despliegue compartido.
 */
export const PEDERNAL_EMPRESA_DE_RECEPCION = "PEDERNAL_EMPRESA_DE_RECEPCION";

export type ConfiguracionDeRecepcion = Readonly<{
  /** El secreto del webhook: no se registra ni se guarda. */
  secretoDelWebhook: string;
  /** En minúsculas. */
  dominioDeRespuestas: string;
  /** La credencial de la API de Resend, para leer el correo recibido: no se registra ni se guarda. */
  claveDeApi: string;
}>;

/**
 * El nombre en minúsculas si es un nombre de host permitido (la MISMA regla de los hosts de las marcas, `normalizarHost`: una regla, un lugar) con al menos `etiquetasMinimas` etiquetas; si no, `null`. Sin puerto, sin punto final y sin mayúsculas escondidas:
 * lo que `normalizarHost` cambia al normalizar no es un nombre de servidor, es otra cosa.
 */
export function nombreDeServidorValido(texto: string, etiquetasMinimas: number): string | null {
  const recortado = texto.trim();
  const host = normalizarHost(recortado);
  if (!host.ok || host.valor !== recortado.toLowerCase()) return null;
  return host.valor.split(".").length >= etiquetasMinimas ? host.valor : null;
}

type Entorno = Readonly<Record<string, string | undefined>>;

export function leerConfiguracionDeRecepcion(entorno: Entorno): ConfiguracionDeRecepcion {
  const problemas: string[] = [];
  const secreto = entorno[PEDERNAL_RESEND_WEBHOOK_SECRET]?.trim() ?? "";
  if (secreto === "") problemas.push(`${PEDERNAL_RESEND_WEBHOOK_SECRET} falta`);
  else if (Array.from(secreto).some((c) => c.trim() === ""))
    problemas.push(`${PEDERNAL_RESEND_WEBHOOK_SECRET} inválida: no puede tener espacios`);
  const dominioCrudo = entorno[PEDERNAL_DOMINIO_DE_RESPUESTAS]?.trim() ?? "";
  const dominio = nombreDeServidorValido(dominioCrudo, 2);
  if (dominioCrudo === "") problemas.push(`${PEDERNAL_DOMINIO_DE_RESPUESTAS} falta`);
  else if (dominio === null)
    problemas.push(
      `${PEDERNAL_DOMINIO_DE_RESPUESTAS} inválida: se espera un dominio como ejemplo.com.ar`,
    );
  const clave = entorno.PEDERNAL_RESEND_API_KEY?.trim() ?? "";
  if (clave === "") problemas.push("PEDERNAL_RESEND_API_KEY falta");
  if (problemas.length > 0) {
    throw new ErrorDeConfiguracion(
      `configuración de recepción de correo incompleta: ${problemas.join("; ")}`,
    );
  }
  return { secretoDelWebhook: secreto, dominioDeRespuestas: dominio as string, claveDeApi: clave };
}

/** El identificador del servidor receptor, o `null` si falta o no sirve (nunca lanza: sin él nada se marca confiable). */
export function leerServidorDeAutenticacion(entorno: Entorno): string | null {
  const crudo = entorno[PEDERNAL_SERVIDOR_DE_AUTENTICACION];
  return crudo === undefined ? null : nombreDeServidorValido(crudo, 1);
}

/** El id declarado, en minúsculas, o `null` si falta o no es un UUID. */
export function leerEmpresaDeRecepcion(entorno: Entorno): string | null {
  const valor = entorno[PEDERNAL_EMPRESA_DE_RECEPCION]?.trim().toLowerCase() ?? "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(valor)
    ? valor
    : null;
}
