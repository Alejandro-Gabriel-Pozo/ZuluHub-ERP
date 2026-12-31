import type { ImporteJson } from "../../primitivas/dinero/importe";

/**
 * Un documento al que apunta un movimiento o un cobro, como lo recibe la pantalla. `enlace` lo decide el SERVIDOR con el permiso (y el alcance) del destino: sin él se ve la referencia y no se enlaza.
 */
export type ReferenciaADocumento = Readonly<{
  destino: "FACTURA" | "FACTURA_CARGADA" | "TICKET";
  id: string;
  /** El tipo de comprobante («FACTURA_B»); `null` en un ticket. */
  tipo: string | null;
  /** El número como se imprime (comprobante) o el número del ticket; `null` si el comprobante todavía no tiene. */
  numero: string | null;
  enlace: boolean;
}>;

/** Lo que un movimiento de la cuenta suma a su fila: el documento del que es, lo que cubrió un pago y lo que le quedó a favor. */
export type ReferenciasDeUnMovimiento = Readonly<{
  documento: ReferenciaADocumento | null;
  cubre: readonly Readonly<{
    documento: ReferenciaADocumento;
    importe: ImporteJson;
    /** `false`: se deshizo; se muestra y no suma. */
    vigente: boolean;
  }>[];
  /** Lo que el pago no cubrió de nada todavía; `null` si no quedó nada. */
  quedaAFavor: ImporteJson | null;
}>;
