import type { ContextoOperativo } from "../contexto/contexto";
import {
  faltaCobrarDirectoEnTx,
  nochesSinPrecioDeLaEstadiaEnTx,
} from "../modulos/reservas/publico";
import { importeCero, importeDesdeTexto, restar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { TxDeApp } from "./conexiones";
import {
  facturasACuentaPendientesEnTx,
  type FacturaACuentaDeLaEstadia,
} from "./facturas-a-cuenta-de-la-estadia";

/**
 * Si el folio de una estadía está CERRADO o abierto, y por qué (dueño: «El folio no esga cerrado hasta q saldo es 0»; «Yo prefiero saber que esta abierto y poder rastrear porqué»). Se DERIVA cada
 * vez, no se guarda. Lo mantiene abierto la plata (lo que debe el huésped, lo que debe quien recibió una factura a cuenta, lo que se le debe a favor) y una noche sin precio; que falte el comprobante, no.
 * Lectura dentro de la transacción de quien llama: el permiso y la sucursal los exige la composición.
 */
export type MotivoDeFolioAbierto =
  | Readonly<{ tipo: "FALTA_COBRAR"; importe: Importe }>
  | Readonly<{ tipo: "A_FAVOR"; importe: Importe }>
  | Readonly<{ tipo: "A_CUENTA"; factura: FacturaACuentaDeLaEstadia }>
  | Readonly<{ tipo: "SIN_PRECIO"; noches: number }>;

/** Lo que ve quien no puede ver cuentas corrientes: que hay algo a cuenta, sin quién, qué factura ni cuánto. */
export type MotivoVisible = MotivoDeFolioAbierto | Readonly<{ tipo: "RESTO_A_CUENTA" }>;

export type EstadoDelFolio = Readonly<{
  cerrado: boolean;
  motivos: readonly MotivoDeFolioAbierto[];
}>;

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

export function motivosDelFolio(
  dato: Readonly<{
    directo: Importe;
    aCuenta: readonly FacturaACuentaDeLaEstadia[];
    nochesSinPrecio: number;
  }>,
): readonly MotivoDeFolioAbierto[] {
  const motivos: MotivoDeFolioAbierto[] = [];
  if (dato.directo.unidades > 0n) motivos.push({ tipo: "FALTA_COBRAR", importe: dato.directo });
  motivos.push(...dato.aCuenta.map((factura) => ({ tipo: "A_CUENTA" as const, factura })));
  if (dato.directo.unidades < 0n) {
    motivos.push({ tipo: "A_FAVOR", importe: restar(importeCero(ARS), dato.directo) });
  }
  if (dato.nochesSinPrecio > 0) {
    motivos.push({ tipo: "SIN_PRECIO", noches: dato.nochesSinPrecio });
  }
  return motivos;
}

/** Cerrado: salió (o se canceló, o no se presentó) y no queda ningún motivo. En la casa o sin entrar, sigue abierto. */
export function estaCerrado(estado: string, motivos: readonly MotivoDeFolioAbierto[]): boolean {
  return ["FINALIZADA", "CANCELADA", "NO_SHOW"].includes(estado) && motivos.length === 0;
}

/** El recorte para quien no tiene `cuenta_corriente.ver` (lo decide el servidor): todas las facturas a cuenta quedan en una sola línea sin datos. */
export function motivosVisibles(
  motivos: readonly MotivoDeFolioAbierto[],
  veCuentaCorriente: boolean,
): readonly MotivoVisible[] {
  if (veCuentaCorriente || !motivos.some((m) => m.tipo === "A_CUENTA")) return motivos;
  const antes = motivos.findIndex((m) => m.tipo === "A_CUENTA");
  const visibles: MotivoVisible[] = motivos.filter((m) => m.tipo !== "A_CUENTA");
  visibles.splice(antes, 0, { tipo: "RESTO_A_CUENTA" });
  return visibles;
}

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
