import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import { ORIGEN_DEL_CARGO_DE_VENTA } from "../modulos/cuenta_corriente/publico";
import { crearLecturaDeSaldado, type SaldosDb } from "../modulos/saldos_de_partes/publico";
import type { SaldadoDeVentas } from "../modulos/ventas/publico";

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
