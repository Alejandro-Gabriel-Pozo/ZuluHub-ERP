/**
 * Límites contra el abuso del formulario público (alta por solicitud §4.2). Dominio puro: la hora entra
 * como dato, el HMAC de la IP o del correo lo calcula la capa de afuera (acá solo se valida su forma).
 *
 * Cómo se usa: por cada regla, el caso cuenta el intento en `limite_de_captacion` (un contador por
 * clave, regla y ventana) y obtiene la cuenta, que YA incluye este intento. `decidirLimite` mira esas
 * cuentas. Con tope N pasan exactamente los intentos 1..N: el N + 1 ya es de más.
 */

import { esHuella, type VentanaDeLimite } from "../../../primitivas/antiabuso/ventanas";

export {
  DURACION_DE_VENTANA_EN_MS,
  inicioDeVentana,
  RETENCION_DE_CONTADORES_EN_MS,
  type VentanaDeLimite,
} from "../../../primitivas/antiabuso/ventanas";

export type CapaDeLimite = "IP" | "CORREO" | "GLOBAL_SOLICITUDES" | "GLOBAL_VERIFICACIONES";

/**
 * Qué ve el interesado al pasarse. `VISIBLE`: «recibimos muchas solicitudes, probá más tarde»;
 * `SILENCIOSO`: la misma respuesta de siempre sin hacer nada (no revela que ese correo ya pidió ni que
 * se lo está usando para bombardear a un tercero).
 */
export type AlPasar = "VISIBLE" | "SILENCIOSO";

export type ReglaDeLimite = Readonly<{
  capa: CapaDeLimite;
  ventana: VentanaDeLimite;
  tope: number;
  alPasar: AlPasar;
}>;

export type ConfiguracionDeLimites = Readonly<{
  /**
   * Tope diario de correos de verificación de toda la plataforma. Tiene que ser como mucho el 50 % de
   * la cuota diaria del plan de Resend, que COMPARTEN las invitaciones de clientes reales (B2): sin ese
   * dato no hay un número honesto, así que no tiene valor por defecto.
   */
  topeGlobalDeVerificacionesPorDia: number;
}>;

/**
 * Las reglas de §4.2. Los topes por IP son holgados a propósito: las redes móviles comparten IP (NAT de
 * operador) y un tope justo bloquearía a personas reales.
 */
export function reglasDeLimite(configuracion: ConfiguracionDeLimites): readonly ReglaDeLimite[] {
  const global = configuracion.topeGlobalDeVerificacionesPorDia;
  if (!Number.isSafeInteger(global) || global < 1) {
    throw new RangeError("el tope global de verificaciones por día debe ser un entero positivo");
  }
  return [
    { capa: "IP", ventana: "HORA", tope: 10, alPasar: "VISIBLE" },
    { capa: "IP", ventana: "DIA", tope: 30, alPasar: "VISIBLE" },
    { capa: "CORREO", ventana: "DIA", tope: 5, alPasar: "SILENCIOSO" },
    { capa: "CORREO", ventana: "SEMANA", tope: 10, alPasar: "SILENCIOSO" },
    { capa: "GLOBAL_SOLICITUDES", ventana: "HORA", tope: 100, alPasar: "VISIBLE" },
    { capa: "GLOBAL_VERIFICACIONES", ventana: "DIA", tope: global, alPasar: "VISIBLE" },
  ];
}

/**
 * La clave del contador, con la forma que exige `limite_clave_ck`. IP y correo van como HMAC (hex de 64
 * dígitos) calculado con el secreto del servidor: un hash sin clave de una IPv4 se revierte probando
 * 2^32 valores, y nunca se guarda la IP ni el correo en claro. Las dos globales no llevan huella.
 */
export function claveDeContador(capa: CapaDeLimite, huella?: string): string {
  if (capa === "GLOBAL_SOLICITUDES") return "global:solicitudes";
  if (capa === "GLOBAL_VERIFICACIONES") return "global:verificaciones";
  if (!esHuella(huella)) {
    throw new RangeError("la huella debe ser un HMAC en hexadecimal minúsculo de 64 dígitos");
  }
  return `${capa === "IP" ? "ip" : "correo"}:${huella}`;
}

/** Lo que devolvió el contador: la regla y la cuenta de la ventana, con este intento incluido. */
export type Observacion = Readonly<{ regla: ReglaDeLimite; cuenta: number }>;

export type DecisionDeLimite =
  | Readonly<{ tipo: "PERMITIDO" }>
  | Readonly<{ tipo: "EXCEDIDO"; capa: CapaDeLimite; visible: boolean }>;

/**
 * Pasa si ninguna cuenta supera su tope. Si se pasan varias, gana la primera `VISIBLE`: avisar «muchas
 * solicitudes» no revela nada de ningún correo, y callar sería dejar a una persona sin explicación.
 * Si solo se pasan silenciosas, gana la primera. La `capa` es para el tablero.
 */
export function decidirLimite(observaciones: readonly Observacion[]): DecisionDeLimite {
  const excedidas = observaciones.filter((o) => o.cuenta > o.regla.tope);
  const elegida = excedidas.find((o) => o.regla.alPasar === "VISIBLE") ?? excedidas[0];
  if (elegida === undefined) return { tipo: "PERMITIDO" };
  return {
    tipo: "EXCEDIDO",
    capa: elegida.regla.capa,
    visible: elegida.regla.alPasar === "VISIBLE",
  };
}
