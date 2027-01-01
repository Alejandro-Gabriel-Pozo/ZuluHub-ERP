import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";

/**
 * La reserva a la que se puede volver desde la factura de una estadía, en la sucursal con la que se trabaja (la ficha no abre la de otra). Es un enlace de ayuda: sin permiso, con otro comprobante o
 * ante cualquier falla, `null` y no se ofrece; el comprobante se sigue viendo.
 */
export async function reservaDeLaFacturaDeEstadia(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  comprobanteId: string,
): Promise<string | null> {
  try {
    const r = await d.consultas().reservaDeUnaFactura(contexto, { comprobanteId });
    return r.ok && r.valor?.sucursalId === sucursalId ? r.valor.reservaId : null;
  } catch (error) {
    console.error(
      `[reservas] no se pudo leer la reserva de la factura (${error instanceof Error ? error.name : "falla que no es un Error"})`,
    );
    return null;
  }
}
