import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { CodigoDeEgresoDeCaja, TxDeCompras } from "./contrato";

/**
 * Los motivos por los que caja no deja meter la plata de un reintegro o devolverla: los que caja distingue, traducidos a los códigos de compras. Son los del egreso de un pago (una sola lista de qué rechaza la caja) menos
 * los dos que hablan de un pago, más los propios del ingreso.
 */
export type CodigoDeIngresoDeCaja =
  | Exclude<CodigoDeEgresoDeCaja, "EGRESO_DE_CAJA_RECHAZADO" | "EGRESO_DE_CAJA_NO_ANULABLE">
  | "INGRESO_DE_CAJA_RECHAZADO"
  | "INGRESO_DE_CAJA_NO_ANULABLE";

/**
 * El puerto de ingreso de efectivo a la caja que declara compras y IMPLEMENTA la composición con caja (Compras CP-4b: compras no importa caja). Es el espejo de `EgresoDeCaja`: corre en la transacción del reintegro y NO
 * autoriza (el permiso es el de la acción de compras que registra o anula el reintegro). Vive aparte del contrato de compras para no hacerlo crecer. `registrar` mete en la caja abierta indicada la plata de la línea en efectivo;
 * `anular` la saca de la MISMA sesión con un registro nuevo (`anulacionId: null` si el reintegro no había entrado a ninguna caja). Sin sesión abierta (o en cierre) falla cerrado con su código: el reintegro no se registra y se
 * puede pedir por otro medio.
 */
export type IngresoDeCaja = Readonly<{
  registrar(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      cajaId: string;
      reintegroId: string;
      /** Texto decimal en pesos (`"6000.00"`): SOLO la línea en efectivo. */
      importe: string;
      motivo: string;
    }>,
  ): Promise<
    Resultado<Readonly<{ movimientoId: string; yaExistia: boolean }>, CodigoDeIngresoDeCaja>
  >;
  /**
   * Anular un PAGO cuyo efectivo salió de una caja ya cerrada (dueño, 29/12/2026, acta A-116): la plata entra HOY a la caja abierta que se indica, con un movimiento nuevo que nombra el original. Una sola vez por pago;
   * caja comprueba que sea la sucursal y el importe de lo que salió y que aquella sesión ya no esté abierta.
   */
  /** De qué sucursal salió el efectivo de ese pago y cuánto fue (texto decimal en pesos); `null` si no salió de ninguna caja. Solo lee. */
  dondeSalio(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ pagoId: string }>,
  ): Promise<Readonly<{ sucursalId: string; efectivo: string }> | null>;
  devolverPago(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ cajaId: string; pagoId: string; importe: string; motivo: string }>,
  ): Promise<
    Resultado<Readonly<{ movimientoId: string; yaExistia: boolean }>, CodigoDeIngresoDeCaja>
  >;
  anular(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ reintegroId: string; motivo: string }>,
  ): Promise<Resultado<Readonly<{ anulacionId: string | null }>, CodigoDeIngresoDeCaja>>;
}>;
