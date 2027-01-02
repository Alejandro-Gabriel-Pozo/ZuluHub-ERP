/**
 * Las ventanas de los contadores contra el abuso de un formulario público y la forma de la huella que identifica a
 * quien envía. Puro: la hora entra como dato y el HMAC lo calcula la capa de afuera (acá solo se valida su forma).
 * La usan la solicitud de alta (plataforma) y la consulta de alojamiento (reservas).
 */

export type VentanaDeLimite = "HORA" | "DIA" | "SEMANA";

export const DURACION_DE_VENTANA_EN_MS: Readonly<Record<VentanaDeLimite, number>> = {
  HORA: 3_600_000,
  DIA: 86_400_000,
  SEMANA: 7 * 86_400_000,
};

/**
 * Los contadores se purgan pasados 8 días: la ventana más larga es una semana y sobra un día. Retener más es retener
 * seudónimos de IP y de contacto más allá de su uso. Las políticas de borrado de la base usan el mismo número.
 */
export const RETENCION_DE_CONTADORES_EN_MS = 8 * 86_400_000;

/**
 * Tres días: del jueves 1 de enero de 1970 (el origen del reloj) al lunes anterior. Es múltiplo de la hora y
 * del día, así que correr la cuenta no cambia dónde empiezan esas ventanas: solo alinea la semana en el lunes.
 */
const DESFASE_DE_LA_SEMANA_EN_MS = 3 * 86_400_000;

/**
 * Dónde empieza la ventana que contiene a `ahora`, en UTC: la hora en punto, la medianoche, o el lunes
 * a las 00:00 (semana ISO). Es la `ventana_inicio` del contador.
 */
export function inicioDeVentana(ventana: VentanaDeLimite, ahora: Date): Date {
  const duracion = DURACION_DE_VENTANA_EN_MS[ventana];
  const inicio =
    Math.floor((ahora.getTime() + DESFASE_DE_LA_SEMANA_EN_MS) / duracion) * duracion -
    DESFASE_DE_LA_SEMANA_EN_MS;
  return new Date(inicio);
}

const HUELLA = /^[0-9a-f]{64}$/;

/** Un HMAC en hexadecimal minúsculo de 64 dígitos: nunca se guarda la IP ni el contacto en claro. */
export function esHuella(huella: string | undefined): huella is string {
  // `String(undefined)` es "undefined", que no tiene la forma: una sola comprobación cubre los dos casos.
  return HUELLA.test(String(huella));
}
