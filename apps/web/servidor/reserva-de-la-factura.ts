import "server-only";
import { reservaDeLaFacturaDeEstadia } from "../../../src/composicion/reserva-de-la-factura-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { dependencias, sucursalDeTrabajo } from "./reservas";

/** El id de la reserva de la factura de una estadía, o `null` si no se ofrece volver a ella. */
export async function reservaDeEstaFactura(
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<string | null> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok
    ? reservaDeLaFacturaDeEstadia(dependencias, contexto, sucursal.dato, comprobanteId)
    : null;
}
