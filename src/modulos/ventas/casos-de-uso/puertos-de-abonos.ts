import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";

/**
 * Lo que ventas necesita de los abonos al anular un ticket (lo declara ventas y lo arma la composición con `abonos`). Si el ticket cobraba una cuota, ese cobro se anula en la MISMA transacción y la
 * cuota queda sin cobrar; si no, no hace nada. Sin el puerto, la base no deja anular un ticket con una cuota cobrada (0441).
 */
export type CuotasDeAbonoDeVentas<Tx> = Readonly<{
  anularCobroEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    datos: Readonly<{ ticketId: string }>,
  ): Promise<void>;
}>;
