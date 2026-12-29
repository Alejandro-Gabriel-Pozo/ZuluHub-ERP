import type { ContextoOperativo } from "../../../contexto/contexto";
import { vigenteYProxima } from "../dominio/vigencia";
import type { TxDeReservas } from "./contrato";

/**
 * En qué habitación se ocupó cada noche de una estadía y de qué tipo era esa habitación ESA noche (para armar la factura del alojamiento), DENTRO de la transacción de quien factura: acá no hay guard
 * (lo exige quien llama); sí el filtro por empresa y la sucursal. Sale de la ocupación vigente, así que un cambio de habitación con el huésped adentro deja cada noche vivida en la suya.
 * Una noche sin ocupación (no dormida por salida anticipada, estadía cancelada o que no se presentó, o fuera de la estadía) no tiene habitación ni tipo: van en `null`, no se adivinan.
 * No es el tipo VENDIDO: ese no se guarda todavía.
 */
export type HabitacionDeLaNoche = Readonly<{
  noche: string;
  habitacionId: string | null;
  /** El nombre actual del tipo que la habitación tenía asignado esa noche. */
  tipoDeLaHabitacion: string | null;
}>;

/** `null`: la estadía no existe en la empresa o es de otra sucursal. Devuelve una fila por cada noche pedida, en el mismo orden. */
export async function habitacionPorNocheEnTx(
  tx: Pick<TxDeReservas, "estadias" | "habitaciones" | "tiposDeHabitacion">,
  contexto: ContextoOperativo,
  dato: Readonly<{ estadiaId: string; sucursalId: string; noches: readonly string[] }>,
): Promise<readonly HabitacionDeLaNoche[] | null> {
  const estadia = await tx.estadias.porId(contexto.empresaId, dato.estadiaId);
  if (estadia === null || estadia.sucursalId !== dato.sucursalId) return null;
  const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, estadia.id);
  const habitaciones = [...new Set(tramos.map((t) => t.habitacionId))];
  const asignaciones = await tx.habitaciones.tiposDe(contexto.empresaId, habitaciones);
  const nombres = new Map<string, string | null>();
  for (const tipoId of new Set(asignaciones.map((a) => a.tipoId))) {
    const tipo = await tx.tiposDeHabitacion.porId(contexto.empresaId, tipoId);
    nombres.set(tipoId, tipo?.nombre ?? null);
  }
  return dato.noches.map((noche) => {
    // `[desde, hasta)`: la noche del día de salida ya no es de ese tramo.
    const habitacionId =
      tramos.find((t) => t.desde <= noche && noche < t.hasta)?.habitacionId ?? null;
    if (habitacionId === null) return { noche, habitacionId: null, tipoDeLaHabitacion: null };
    const deLaHabitacion = asignaciones.filter((a) => a.habitacionId === habitacionId);
    const asignada = vigenteYProxima(deLaHabitacion, noche).vigente;
    return {
      noche,
      habitacionId,
      tipoDeLaHabitacion: asignada === null ? null : (nombres.get(asignada.tipoId) ?? null),
    };
  });
}
