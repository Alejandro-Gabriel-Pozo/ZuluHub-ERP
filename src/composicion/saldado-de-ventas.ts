import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { crearRepositorioDeMovimientosDeDinero, type CajaDb } from "../modulos/caja/publico";
import {
  ORIGEN_DEL_CARGO_DE_VENTA,
  asignadoVigenteDelTicketEnTx,
  crearRepositorioDeNotasAplicadas,
  type CuentaDelClienteDb,
} from "../modulos/cuenta_corriente/publico";
import {
  comprobantesEmitidosQueValen,
  crearLecturasDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import { crearLecturaDeSaldado, type SaldosDb } from "../modulos/saldos_de_partes/publico";
import type { SaldadoDeVentas } from "../modulos/ventas/publico";
import { importeCero, restar, sumar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { LecturasDeLaVentaSaldada } from "./anonimizacion-de-partes";
import { armarTxDeSaldos } from "./libro-de-saldos";

/** Con qué se saldó cada venta a cuenta: ventas lo declara y acá se lee del libro, sobre la conexión de la transacción. */
export function armarSaldadoDeVentas(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): SaldadoDeVentas {
  const lectura = crearLecturaDeSaldado(db.withTables<SaldosDb>());
  const notas = crearRepositorioDeNotasAplicadas(db.withTables<CuentaDelClienteDb>());
  return {
    async notasParaAnular(empresa, ticketId, cobranzaId) {
      const libro = armarTxDeSaldos(db);
      const asignado = await asignadoVigenteDelTicketEnTx(
        { ...libro, notasAplicadas: notas },
        empresa,
        ticketId,
      );
      let porCancelar = importeCero(ARS);
      if (cobranzaId !== null) {
        porCancelar = await crearRepositorioDeMovimientosDeDinero(
          db.withTables<CajaDb>(),
        ).devolvibleDeOrigen(empresa, "ventas.cobranza_de_ticket", cobranzaId);
      } else {
        const cargo = await libro.asientos.porOrigen(
          empresa,
          ORIGEN_DEL_CARGO_DE_VENTA,
          ticketId,
          1,
        );
        if (cargo !== null) porCancelar = cargo.importe;
      }
      let creditoSinUsar: Importe | null = null;
      for (const asientoId of await notas.excedentesDelTicket(empresa, ticketId)) {
        const estado = await libro.saldos.estadoDeAsiento(empresa, asientoId);
        if (estado === null || estado.anulado) continue;
        const libre = restar(estado.tope, estado.imputado);
        creditoSinUsar = creditoSinUsar === null ? libre : sumar(creditoSinUsar, libre);
      }
      return { asignado, porCancelar, creditoSinUsar };
    },
    deLosTickets: (empresa, ticketIds, bloquear) =>
      lectura.deLosCargos(empresa, ORIGEN_DEL_CARGO_DE_VENTA, ticketIds, bloquear),
  };
}

export function armarLecturasDeLaVentaSaldada(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): LecturasDeLaVentaSaldada {
  const comprobantes = crearLecturasDeComprobantes(db.withTables<FiscalDb>());
  return {
    saldado: armarSaldadoDeVentas(db),
    emitidos: (empresa, ids) => comprobantesEmitidosQueValen(comprobantes, empresa, ids),
  };
}
