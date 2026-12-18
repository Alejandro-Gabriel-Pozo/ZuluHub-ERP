import type { TipoDeMedio } from "../estados";

/**
 * «Con qué se pagó» un cobro por QR (dueño, 17/12/2026: «QR debe poder seleccionar entre tarjeta de crédito, tarjeta de débito o transferencia. Pero no pedir esos datos, porque los QR no los dejan»; DEC-CAJ-124).
 * Es una SELECCIÓN opcional que solo se registra: NO es un «dato del cobro» (cupón, últimos 4, marca, cuotas, DNI), no se pide, no deja pendientes y no cambia el arqueo ni la conciliación, que siguen por medio QR.
 * Lista cerrada, la misma que `cobro_con_que_se_pago_ck` de la base (una prueba de integración las compara). Solo un cobro cuyo medio es QR puede llevarla.
 */
export const CON_QUE_SE_PAGO = ["TARJETA_CREDITO", "TARJETA_DEBITO", "TRANSFERENCIA"] as const;
export type ConQueSePago = (typeof CON_QUE_SE_PAGO)[number];

/** Los tipos de medio cuyo cobro admite la selección. Lista de permitidos: un tipo nuevo no la admite hasta que alguien lo sume acá y en la base. */
export const TIPOS_DE_MEDIO_CON_QUE_SE_PAGO: readonly TipoDeMedio[] = ["QR"];

export const esConQueSePago = (valor: unknown): valor is ConQueSePago =>
  typeof valor === "string" && (CON_QUE_SE_PAGO as readonly string[]).includes(valor);

/** `INVALIDO`: no es una de las tres opciones. `NO_ADMITIDO`: el medio del cobro no es QR. Ausente (`undefined`) es válido y se guarda como `null`. */
export type ErrorDeConQueSePago = "INVALIDO" | "NO_ADMITIDO";

export function validarConQueSePago(
  valor: unknown,
  tipoDeMedio: TipoDeMedio,
): ConQueSePago | null | ErrorDeConQueSePago {
  if (valor === undefined) return null;
  if (!esConQueSePago(valor)) return "INVALIDO";
  return TIPOS_DE_MEDIO_CON_QUE_SE_PAGO.includes(tipoDeMedio) ? valor : "NO_ADMITIDO";
}
