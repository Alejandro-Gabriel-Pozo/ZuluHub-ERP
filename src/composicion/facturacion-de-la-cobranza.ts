import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  crearRepositorioDeNotasAplicadas,
  type CuentaDelClienteDb,
} from "../modulos/cuenta_corriente/publico";
import type { FacturacionDeLaCobranza } from "../modulos/caja/publico";
import {
  crearLecturasDeComprobantes,
  facturacionDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import { crearRepositorioDeTickets, type VentasDb } from "../modulos/ventas/publico";
import { importeCero, restar } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { EmpresaId } from "../primitivas/identificadores/marca";

/**
 * C2: el puerto `facturacionDeLaCobranza` de Caja, con ventas (qué comprobantes facturaron el ticket de la cobranza) y fiscal (su estado y sus notas de crédito AUTORIZADAS): Caja no importa ninguno, la
 * composición los une, sobre la misma conexión de la transacción. Los armados de prueba de caja lo usan igual (una sola regla, un lugar).
 */
export function armarFacturacionDeLaCobranza(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): (empresa: EmpresaId, cobranzaId: string) => Promise<FacturacionDeLaCobranza | null> {
  return async (empresa, cobranzaId) => {
    const ids = await crearRepositorioDeTickets(db.withTables<VentasDb>()).comprobantesDeLaCobranza(
      empresa,
      cobranzaId,
    );
    const f = await facturacionDeComprobantes(
      crearLecturasDeComprobantes(db.withTables<FiscalDb>()),
      empresa,
      ids,
      ARS,
    );
    // C1: lo que una nota de crédito ya asignó a la cuenta del cliente NO respalda otra devolución (una nota no vale dos veces).
    const ticket = await crearRepositorioDeTickets(db.withTables<VentasDb>()).ticketDeLaCobranza(
      empresa,
      cobranzaId,
    );
    const asignado =
      ticket === null
        ? importeCero(ARS)
        : await crearRepositorioDeNotasAplicadas(
            db.withTables<CuentaDelClienteDb>(),
          ).asignadoDelTicket(empresa, ticket);
    const libre = restar(f.acreditadoFirme, asignado);
    return {
      facturado: f.facturado,
      acreditadoFirme: libre.unidades < 0n ? importeCero(ARS) : libre,
    };
  };
}
