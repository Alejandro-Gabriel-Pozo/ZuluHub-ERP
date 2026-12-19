import { ErrorDeConfiguracion } from "../postgres/errores";

/**
 * Configuración de la RECEPCIÓN de las respuestas por correo (tramo 4, C4). Acá solo viven los NOMBRES de las variables: los valores los carga el dueño en Vercel y no pasan nunca por el repositorio. Falla cerrado y los mensajes nombran la variable y el motivo,
 * nunca el valor. La clave de la API (`PEDERNAL_RESEND_API_KEY`) es la misma del envío: se declara en `configuracion.ts`.
 *  · `PEDERNAL_RESEND_WEBHOOK_SECRET`: el secreto con que Resend firma el webhook (esquema Svix, `whsec_…`). Su forma fina la valida `verificarLaFirmaDelWebhook`.
 *  · `PEDERNAL_DOMINIO_DE_RESPUESTAS`: el dominio donde llegan las respuestas (`p-<token>@<dominio>`): el mismo con que se arma el `Reply-To` del pedido.
 *  · `PEDERNAL_SERVIDOR_DE_AUTENTICACION`: el identificador del servidor receptor que escribe `authentication-results` (lo que va antes del primer `;`). Es OPCIONAL: sin él ninguna respuesta se marca confiable (DESCONOCIDA, falla cerrado).
 * Lo permitido de un nombre de servidor: etiquetas de letras ASCII, dígitos y `-` separadas por puntos (sin empezar ni terminar con `-`), de a lo sumo 63 caracteres cada una y 253 en total. Se normaliza a minúsculas.
 * Chequeo: `configuracion-de-recepcion.test.ts`.
 */
export const PEDERNAL_RESEND_WEBHOOK_SECRET = "PEDERNAL_RESEND_WEBHOOK_SECRET";
export const PEDERNAL_DOMINIO_DE_RESPUESTAS = "PEDERNAL_DOMINIO_DE_RESPUESTAS";
export const PEDERNAL_SERVIDOR_DE_AUTENTICACION = "PEDERNAL_SERVIDOR_DE_AUTENTICACION";

export type ConfiguracionDeRecepcion = Readonly<{
  /** El secreto del webhook: no se registra ni se guarda. */
  secretoDelWebhook: string;
  /** En minúsculas. */
  dominioDeRespuestas: string;
  /** La credencial de la API de Resend, para leer el correo recibido: no se registra ni se guarda. */
  claveDeApi: string;
}>;

const LARGO_MAXIMO_DE_ETIQUETA = 63;
const LARGO_MAXIMO_DE_NOMBRE = 253;
const GUION = "-";
const PUNTO = ".";
const CODIGO_0 = 0x30;
const CODIGO_9 = 0x39;
const CODIGO_A = 0x61;
const CODIGO_Z = 0x7a;

const esLetraODigito = (caracter: string): boolean => {
  const punto = caracter.codePointAt(0) ?? 0;
  return (punto >= CODIGO_0 && punto <= CODIGO_9) || (punto >= CODIGO_A && punto <= CODIGO_Z);
};

const esEtiquetaValida = (etiqueta: string): boolean =>
  etiqueta.length >= 1 &&
  etiqueta.length <= LARGO_MAXIMO_DE_ETIQUETA &&
  !etiqueta.startsWith(GUION) &&
  !etiqueta.endsWith(GUION) &&
  Array.from(etiqueta).every((c) => esLetraODigito(c) || c === GUION);

/** El nombre en minúsculas si es un nombre de servidor permitido con al menos `etiquetasMinimas` etiquetas; si no, `null`. */
export function nombreDeServidorValido(texto: string, etiquetasMinimas: number): string | null {
  const nombre = texto.trim().toLowerCase();
  if (nombre.length === 0 || nombre.length > LARGO_MAXIMO_DE_NOMBRE) return null;
  const etiquetas = nombre.split(PUNTO);
  if (etiquetas.length < etiquetasMinimas) return null;
  return etiquetas.every(esEtiquetaValida) ? nombre : null;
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
  if (problemas.length > 0 || dominio === null) {
    throw new ErrorDeConfiguracion(
      `configuración de recepción de correo incompleta: ${problemas.join("; ")}`,
    );
  }
  return { secretoDelWebhook: secreto, dominioDeRespuestas: dominio, claveDeApi: clave };
}

/** El identificador del servidor receptor, o `null` si falta o no sirve (nunca lanza: sin él nada se marca confiable). */
export function leerServidorDeAutenticacion(entorno: Entorno): string | null {
  const crudo = entorno[PEDERNAL_SERVIDOR_DE_AUTENTICACION];
  return crudo === undefined ? null : nombreDeServidorValido(crudo, 1);
}
