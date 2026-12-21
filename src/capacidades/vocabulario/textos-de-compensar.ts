import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Compensar cuentas» (prefijo `cuenta_corriente.compensar.`, D): el orquestador los aceptó por la delegación de la fila 173 con la fuente de la compensación (`DEC-CCL-023`).
 * Lo demás de la pantalla reutiliza claves que ya existían (movimiento, pendiente, vencida, motivo, anular, anulado, importe, ver la cuenta, Salón y Mostrador).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CCL-023" };
const DE: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-compensar.ts",
  nombre: "textosDeCompensar",
};
const aceptado = (porDefecto: string) =>
  ({ porDefecto, usos: [DE] as const, fuente: FUENTE }) as const;

export const TEXTOS_DE_COMPENSAR = {
  "cuenta_corriente.compensar.titulo": aceptado("Compensar cuentas"),
  "cuenta_corriente.compensar.nos_debe": aceptado("Lo que nos debe"),
  "cuenta_corriente.compensar.le_debemos": aceptado("Lo que le debemos"),
  "cuenta_corriente.compensar.importe": aceptado("Importe a compensar"),
  "cuenta_corriente.compensar.referencia": aceptado("Referencia"),
  "cuenta_corriente.compensar.compensar": aceptado("Compensar"),
  "cuenta_corriente.compensar.lados_desiguales": aceptado(
    "Los dos lados tienen que sumar lo mismo",
  ),
  "cuenta_corriente.compensar.hechas": aceptado("Compensaciones hechas"),
} as const;
