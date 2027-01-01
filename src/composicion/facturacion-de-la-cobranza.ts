import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  asignadoVigenteDelTicketEnTx,
  crearRepositorioDeNotasAplicadas,
  type CuentaDelClienteDb,
} from "../modulos/cuenta_corriente/publico";
import {
  crearRepositorioDeMovimientosDeDinero,
  devueltoDeLaCobranza,
  quedaNotaDeCreditoPendiente,
  type CajaDb,
  type FacturacionDeLaCobranza,
} from "../modulos/caja/publico";
import {
  crearLecturasDeComprobantes,
  facturacionDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import { crearRepositorioDeTickets, type VentasDb } from "../modulos/ventas/publico";
import { importeCero } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { armarTxDeSaldos } from "./libro-de-saldos";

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
    // Lo que una nota de crédito tiene puesto a favor del cliente, aunque ya lo haya usado (una nota reabierta al facturar de nuevo ya no cuenta).
    const ticket = await crearRepositorioDeTickets(db.withTables<VentasDb>()).ticketDeLaCobranza(
      empresa,
      cobranzaId,
    );
    const asignado =
      ticket === null
        ? importeCero(ARS)
        : await asignadoVigenteDelTicketEnTx(
            {
              ...armarTxDeSaldos(db),
              notasAplicadas: crearRepositorioDeNotasAplicadas(db.withTables<CuentaDelClienteDb>()),
            },
            empresa,
            ticket,
          );
    return {
      facturado: f.facturado,
      acreditadoFirme: f.acreditadoFirme,
      puestoAFavor: asignado,
    };
  };
}

/** Para la ficha del ticket: si de esta cobranza falta la nota de crédito. Es una lectura, con lo mismo que mira el tope al devolver. */
export function armarNotaDeCreditoPendiente(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): (empresa: EmpresaId, cobranzaId: string) => Promise<boolean> {
  const facturacion = armarFacturacionDeLaCobranza(db);
  const movimientosDeDinero = crearRepositorioDeMovimientosDeDinero(db.withTables<CajaDb>());
  return async (empresa, cobranzaId) => {
    const f = await facturacion(empresa, cobranzaId);
    if (f === null || !f.facturado) return false;
    const { total } = await devueltoDeLaCobranza({ movimientosDeDinero }, empresa, cobranzaId);
    return quedaNotaDeCreditoPendiente({ ...f, devuelto: total });
  };
}
