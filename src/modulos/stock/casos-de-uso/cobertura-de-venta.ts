import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  situacionDeConsumo,
  type AvisoDeExplosion,
  type ProductoParaExplotar,
} from "../dominio/explosion";
import type { TxDeStock } from "./contrato";

export const ACCION_DE_CONSUMO_SIN_COBERTURA = "CONSUMO_SIN_COBERTURA";
export const ENTIDAD_DEL_EJEMPLAR = "ejemplar_de_ticket";

/**
 * Deja constancia, en la MISMA transacción del cierre, de cada insumo de una opción que se vendió sin artículo activo ni receta (`INSUMO_SIN_ARTICULO`, DEC-STK-026): la venta pasa y no descuenta, y
 * el aviso al cobrar sale de acá. Una auditoría por insumo (aunque la venta lo lleve en varias líneas), con la sucursal para el alcance. Repetir no duplica: un insumo que ese ejemplar ya tiene anotado no se
 * escribe otra vez (la repetición normal ya sale antes por «yaExistia»; esto cubre la salida que no escribió ningún movimiento). Sin persona (el sistema) la constancia queda sin actor.
 */
export async function registrarConsumoSinCobertura(
  tx: Pick<TxDeStock, "auditoria" | "coberturaDeConsumoDeStock">,
  contexto: ContextoOperativo,
  datos: Readonly<{ ejemplarId: string; sucursalId: string; avisos: readonly AvisoDeExplosion[] }>,
): Promise<void> {
  const insumos = [
    ...new Set(datos.avisos.flatMap((a) => (a.tipo === "INSUMO_SIN_ARTICULO" ? [a.insumoId] : []))),
  ].sort();
  if (insumos.length === 0) return;
  const previas = await tx.coberturaDeConsumoDeStock.deUnEjemplar(contexto.empresaId, {
    alcance: "TODAS",
    ejemplarId: datos.ejemplarId,
  });
  const anotados = new Set(previas.map((p) => p.insumoId));
  for (const insumoId of insumos.filter((i) => !anotados.has(i))) {
    await tx.auditoria.registrar({
      empresaId: contexto.empresaId,
      actorPersonaId: contexto.personaId,
      accion: ACCION_DE_CONSUMO_SIN_COBERTURA,
      entidad: ENTIDAD_DEL_EJEMPLAR,
      entidadId: datos.ejemplarId,
      despues: { insumoId, sucursalId: datos.sucursalId },
    });
  }
}

/**
 * ¿Este insumo de una opción NO tiene de dónde descontar? (DEC-STK-026): ni artículo activo ni receta vigente con algo adentro. Es la MISMA regla con la que la venta decide el aviso
 * `INSUMO_SIN_ARTICULO` (`situacionDeConsumo`, una regla, un lugar): al cargar la opción se mira antes, con lo que hay hoy, y al vender se registra lo que pasó. Pura.
 */
export function insumoSinCobertura(insumo: ProductoParaExplotar): boolean {
  const situacion = situacionDeConsumo(insumo);
  return situacion !== "ARTICULO" && situacion !== "COMPOSICION";
}
