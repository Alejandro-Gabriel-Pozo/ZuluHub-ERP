import type { ContextoOperativo } from "../contexto/contexto";
import {
  faltaCobrarDirectoEnTx,
  nochesSinPrecioDeLaEstadiaEnTx,
} from "../modulos/reservas/publico";
import { importeCero, importeDesdeTexto, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { TxDeApp } from "./conexiones";
import { facturasACuentaPendientesEnTx } from "./facturas-a-cuenta-de-la-estadia";
import { estaCerrado, motivosDelFolio, type EstadoDelFolio } from "./motivos-del-folio";

/**
 * Si el folio de una estadía está CERRADO o abierto, y por qué (dueño: «El folio no esga cerrado hasta q saldo es 0»; «Yo prefiero saber que esta abierto y poder rastrear porqué»). Se DERIVA cada
 * vez, no se guarda. Lo mantiene abierto la plata (lo que debe el huésped, lo que debe quien recibió una factura a cuenta, lo que se le debe a favor) y una noche sin precio; que falte el comprobante, no.
 * Lectura dentro de la transacción de quien llama: el permiso y la sucursal los exige la composición.
 */

/** Lo que falta cobrarle al huésped (negativo: a favor), sin lo que quedó a cuenta. Lo calcula Reservas: acá no se vuelve a escribir. */
export type FaltaCobrarDirecto = (
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadia: Readonly<{ estadiaId: string; sucursalId: string }>,
) => Promise<Importe>;

/** La de Reservas; con saldo negativo (plata del cliente sin usar) lo directo viene en cero y lo que hay a favor es el saldo. */
export const faltaCobrarDeReservas: FaltaCobrarDirecto = async (tx, contexto, { estadiaId }) => {
  const estadia = await tx.estadias.porId(contexto.empresaId, estadiaId);
  if (estadia === null) return importeCero(ARS);
  const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadiaId);
  const { saldo, directo } = await faltaCobrarDirectoEnTx(tx, contexto, estadia, cuenta);
  return importeDesdeTexto(ARS, saldo.startsWith("-") ? saldo : directo);
};

export async function estadoDelFolioEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadia: Readonly<{ estadiaId: string; sucursalId: string }>,
  faltaCobrarDirecto: FaltaCobrarDirecto,
): Promise<EstadoDelFolio | null> {
  const fila = await tx.estadias.porId(contexto.empresaId, estadia.estadiaId);
  if (fila === null || fila.sucursalId !== estadia.sucursalId) return null;
  const motivos = motivosDelFolio({
    directo: await faltaCobrarDirecto(tx, contexto, estadia),
    aCuenta: await facturasACuentaPendientesEnTx(tx, contexto, fila.id),
    nochesSinPrecio: (await nochesSinPrecioDeLaEstadiaEnTx(tx, contexto, fila)).length,
  });
  return { cerrado: estaCerrado(fila.estado, motivos), motivos };
}
