import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  ORIGEN_DEL_CARGO_DE_VENTA,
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
import type { LecturasDeLaVentaSaldada } from "./anonimizacion-de-partes";

/** Con qué se saldó cada venta a cuenta: ventas lo declara y acá se lee del libro, sobre la conexión de la transacción. */
export function armarSaldadoDeVentas(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): SaldadoDeVentas {
  const lectura = crearLecturaDeSaldado(db.withTables<SaldosDb>());
  return {
    asignadoPorNotas: (empresa, ticketId) =>
      crearRepositorioDeNotasAplicadas(db.withTables<CuentaDelClienteDb>()).asignadoDelTicket(
        empresa,
        ticketId,
      ),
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
