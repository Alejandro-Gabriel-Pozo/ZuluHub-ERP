import type { ContextoOperativo } from "../../../contexto/contexto";
import type { CantidadConSigno } from "../../../primitivas/cantidad/con-signo";
import { elegirLoteDelExcedente } from "../dominio/lotes";
import { jornadasDe } from "./lectura-de-lotes";
import { llaveDeSaldo } from "../persistencia/repositorio-de-movimientos";
import type { TxDeStock } from "./contrato";
import { saldoComoCantidad } from "./movimiento-en-tx";

/**
 * Lo que stock ofrece a la conciliación de una tanda (producción), en la transacción del llamador. Una regla, un lugar: el saldo se lee con la misma función que el libro.
 *
 * `saldoBajoCerradura`: la existencia de un artículo en un depósito leída BLOQUEANDO su fila de saldo (`FOR UPDATE`), igual que el movimiento: quien concilia el mismo producto a la vez espera y ve
 * lo que dejó el anterior. Cero si nunca tuvo movimientos. Previene calcular el teórico antes de la cerradura (leer, decidir, escribir).
 */
export async function saldoBajoCerradura(
  tx: Pick<TxDeStock, "movimientosDeStock">,
  contexto: Pick<ContextoOperativo, "empresaId">,
  par: Readonly<{ depositoId: string; articuloId: string }>,
): Promise<CantidadConSigno> {
  const saldos = await tx.movimientosDeStock.leerSaldos(contexto.empresaId, [par], true);
  return saldoComoCantidad(saldos.get(llaveDeSaldo(par.depositoId, par.articuloId)) ?? "0");
}

/**
 * Dónde entra el EXCEDENTE de una conciliación (DEC-PRO-103). `conLotes: false`: el artículo no lleva control de lote activo y el ajuste es por existencia total. Con control activo (la fecha de negocio es la de hoy en la sucursal del depósito), `loteId` es el lote
 * real disponible de vencimiento más próximo con existencia, o `null` si no hay ninguno: entonces no se ajusta hacia arriba (nunca se crea un lote ni una fecha).
 */
export async function loteParaElExcedente(
  tx: Pick<TxDeStock, "lotesDeStock" | "depositos" | "sucursales">,
  contexto: Pick<ContextoOperativo, "empresaId" | "ahora">,
  par: Readonly<{ depositoId: string; articuloId: string }>,
): Promise<Readonly<{ conLotes: boolean; loteId: string | null }>> {
  const controles = await tx.lotesDeStock.controlesDe(contexto.empresaId, [par.articuloId]);
  if (controles.get(par.articuloId)?.activo !== true) return { conLotes: false, loteId: null };
  const deposito = await tx.depositos.obtener(contexto.empresaId, par.depositoId);
  if (deposito === null) throw new Error("stock: el depósito de la conciliación no existe");
  // La jornada de HOY en la sucursal del depósito (la misma fórmula con que la base fecha el movimiento): ahí se mide si el lote está vencido.
  const fechaDeNegocio = (await jornadasDe(tx, [deposito.sucursalId], contexto.ahora)).get(
    deposito.sucursalId,
  );
  if (fechaDeNegocio === undefined)
    throw new Error("stock: la sucursal del depósito no se puede fechar");
  const candidatos = await tx.lotesDeStock.candidatos(
    contexto.empresaId,
    par.depositoId,
    par.articuloId,
  );
  return { conLotes: true, loteId: elegirLoteDelExcedente(candidatos, fechaDeNegocio) };
}
