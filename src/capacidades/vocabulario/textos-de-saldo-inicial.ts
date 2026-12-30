import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos del saldo inicial de un cliente (0277; prefijo `cuenta_corriente.saldo_inicial.`): el dueño pidió cargarlo (29/12/2026, A-115); las palabras las puso el orquestador (`DEC-CCL-054`) y esperan su OK.
 * Lo demás de la pantalla reutiliza claves que ya existían (importe, motivo, ver la cuenta).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CCL-054" };
const DE: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente.ts",
  nombre: "textosDeCuentaCorriente",
};
const aceptado = (porDefecto: string) =>
  ({ porDefecto, usos: [DE] as const, fuente: FUENTE }) as const;

export const TEXTOS_DE_SALDO_INICIAL = {
  "cuenta_corriente.saldo_inicial.titulo": aceptado("Saldo inicial"),
  "cuenta_corriente.saldo_inicial.cargar": aceptado("Cargar saldo inicial"),
  "cuenta_corriente.saldo_inicial.anular": aceptado("Anular saldo inicial"),
  "cuenta_corriente.saldo_inicial.con_cobros": aceptado(
    "Este saldo inicial ya tiene cobros. Para anularlo, primero anulá la cobranza.",
  ),
  "cuenta_corriente.saldo_inicial.cambio": aceptado(
    "Otra persona cambió el saldo inicial. Revisalo y volvé a intentar.",
  ),
} as const;
