import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeCero, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { TxDeSaldos } from "../../saldos_de_partes/publico";
import { ORIGEN_DEL_CARGO_DE_VENTA } from "../dominio/cargo-de-venta";
import type { RepositorioDeNotasAplicadas } from "../persistencia/repositorio-de-notas-aplicadas";
import { asignadoVigenteDelTicketEnTx } from "./reabrir-deuda-del-ticket";

/**
 * Cuánto de lo que la venta cargó a la cuenta ya lo cancelaron las notas de crédito aplicadas (lo imputado más lo que quedó a favor). Lo pregunta quien anula la venta, DENTRO de su transacción y con el
 * ticket ya tomado (el mismo orden que la aplicación de la nota): anular lo cancelado otra vez dejaría el mismo importe a favor dos veces (dueño, 26/12/2026). Sin cargo, los dos en cero.
 */
export async function notasEnLaCuentaDelTicketEnTx(
  tx: TxDeSaldos &
    Readonly<{ notasAplicadas: Pick<RepositorioDeNotasAplicadas, "aplicadasDelTicket"> }>,
  contexto: ContextoOperativo,
  entrada: Readonly<{ ticketId: string }>,
): Promise<Readonly<{ asignadoPorNotas: Importe; cargo: Importe }>> {
  const original = await tx.asientos.porOrigen(
    contexto.empresaId,
    ORIGEN_DEL_CARGO_DE_VENTA,
    entrada.ticketId,
    1,
  );
  if (original === null) {
    return { asignadoPorNotas: importeCero(ARS), cargo: importeCero(ARS) };
  }
  return {
    asignadoPorNotas: await asignadoVigenteDelTicketEnTx(tx, contexto.empresaId, entrada.ticketId),
    cargo: original.importe,
  };
}
