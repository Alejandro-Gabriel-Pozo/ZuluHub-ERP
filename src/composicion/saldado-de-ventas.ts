import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { ORIGEN_DEL_CARGO_DE_VENTA } from "../modulos/cuenta_corriente/publico";
import {
  comprobantesEmitidosQueValen,
  crearLecturasDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import { crearLecturaDeSaldado, type SaldosDb } from "../modulos/saldos_de_partes/publico";
import type { SaldadoDeVentas } from "../modulos/ventas/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";

/** Con qué se saldó cada venta a cuenta: ventas lo declara y acá se lee del libro, sobre la conexión de la transacción. */
export function armarSaldadoDeVentas(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): SaldadoDeVentas {
  const lectura = crearLecturaDeSaldado(db.withTables<SaldosDb>());
  return {
    deLosTickets: (empresa, ticketIds, bloquear) =>
      lectura.deLosCargos(empresa, ORIGEN_DEL_CARGO_DE_VENTA, ticketIds, bloquear),
  };
}

/** Lo que la anonimización mira de una venta a cuenta: con qué se saldó y si su factura ya salió. */
export type LecturasDeLaVentaSaldada = Readonly<{
  saldado: SaldadoDeVentas;
  /** Los comprobantes de esa lista que ya salieron (autorizados) y siguen valiendo. */
  emitidos(empresa: EmpresaId, comprobanteIds: readonly string[]): Promise<ReadonlySet<string>>;
}>;

export function armarLecturasDeLaVentaSaldada(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): LecturasDeLaVentaSaldada {
  const comprobantes = crearLecturasDeComprobantes(db.withTables<FiscalDb>());
  return {
    saldado: armarSaldadoDeVentas(db),
    emitidos: (empresa, ids) => comprobantesEmitidosQueValen(comprobantes, empresa, ids),
  };
}
