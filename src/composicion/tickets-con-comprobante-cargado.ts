import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { crearRepositorioDeComprobantesACuenta } from "../modulos/cuenta_corriente/publico";
import { crearRepositoriosDeVentaSinEmision } from "../modulos/venta_sin_emision/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";

/**
 * Qué tickets tienen un cobro vinculado a un comprobante de venta cargado vigente (CVC-4a; DEC-CVC-002): «Pendientes de facturar» de ventas los descarta. Ventas no importa el módulo de comprobantes cargados: lo une la composición,
 * con una lectura (sin escribir) sobre la misma conexión de la transacción.
 */
export type TicketsConComprobanteCargado = Readonly<{
  deLosTickets(empresa: EmpresaId, ticketIds: readonly string[]): Promise<ReadonlySet<string>>;
}>;

export function armarTicketsConComprobanteCargado(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): TicketsConComprobanteCargado {
  const { vinculosDeCobros } = crearRepositoriosDeVentaSinEmision(db);
  const incluidos = crearRepositorioDeComprobantesACuenta(db);
  return {
    async deLosTickets(empresa, ticketIds) {
      const porCobro = await vinculosDeCobros.ticketsConVinculoVigente(empresa, ticketIds);
      const enFactura = await incluidos.ticketsEnFactura(empresa, ticketIds);
      return new Set([...porCobro, ...enFactura]);
    },
  };
}
