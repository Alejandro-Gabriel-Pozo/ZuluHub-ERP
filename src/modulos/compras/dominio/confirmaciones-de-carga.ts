/**
 * Lo que la persona ya CONFIRMÓ después de un aviso del servidor al cargar un comprobante del proveedor: hoy, la diferencia con el total del papel (DEC-COM-287). La confirmación nombra el VALOR avisado (el importe), así que si lo
 * escrito cambia deja de valer y el servidor vuelve a avisar. No entra en la huella del pedido: no cambia lo que se guarda.
 */
export type ConfirmacionesDeCarga = Readonly<{
  /** El importe de la diferencia que se mostró, texto decimal en pesos. */
  diferencia?: string;
}>;

const CAMPOS: readonly string[] = ["diferencia"];

/** Lista de permitidos: ausente es «nada confirmado»; un campo de más o de otro tipo es inválido (`undefined`). */
export function leerConfirmaciones(valor: unknown): ConfirmacionesDeCarga | null | undefined {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) return undefined;
  if (!Object.keys(valor).every((campo) => CAMPOS.includes(campo))) return undefined;
  const { diferencia } = valor as Record<string, unknown>;
  if (diferencia !== undefined && typeof diferencia !== "string") return undefined;
  return diferencia === undefined ? {} : { diferencia };
}
