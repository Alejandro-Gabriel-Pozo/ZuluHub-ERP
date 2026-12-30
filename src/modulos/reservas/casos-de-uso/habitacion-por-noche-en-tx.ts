import type { ContextoOperativo } from "../../../contexto/contexto";
import type { TxDeReservas } from "./contrato";
import { habitacionYTipoPorNoche } from "./tipo-de-la-noche";

/**
 * En qué habitación se ocupó cada noche de una estadía y de qué tipo era esa habitación ESA noche (para armar la factura del alojamiento), DENTRO de la transacción de quien factura: acá no hay guard
 * (lo exige quien llama); sí el filtro por empresa y la sucursal. Sale de la ocupación vigente, así que un cambio de habitación con el huésped adentro deja cada noche vivida en la suya.
 * Una noche sin ocupación (no dormida por salida anticipada, estadía cancelada o que no se presentó, o fuera de la estadía) no tiene habitación ni tipo: van en `null`, no se adivinan.
 * El tipo VENDIDO es otra cosa: el que quedó guardado en la noche al venderla (`null` en las noches anteriores a que se guardara).
 */
export type HabitacionDeLaNoche = Readonly<{
  noche: string;
  habitacionId: string | null;
  /** El nombre actual del tipo que la habitación tenía asignado esa noche. */
  tipoDeLaHabitacion: string | null;
  /** El nombre actual del tipo que se vendió esa noche. */
  tipoVendido: string | null;
}>;

/** `null`: la estadía no existe en la empresa o es de otra sucursal. Devuelve una fila por cada noche pedida, en el mismo orden. */
export async function habitacionPorNocheEnTx(
  tx: Pick<TxDeReservas, "estadias" | "habitaciones" | "tiposDeHabitacion" | "renglonesPactados">,
  contexto: ContextoOperativo,
  dato: Readonly<{ estadiaId: string; sucursalId: string; noches: readonly string[] }>,
): Promise<readonly HabitacionDeLaNoche[] | null> {
  const estadia = await tx.estadias.porId(contexto.empresaId, dato.estadiaId);
  if (estadia === null || estadia.sucursalId !== dato.sucursalId) return null;
  const porNoche = await habitacionYTipoPorNoche(tx, contexto, estadia.id, dato.noches);
  const vendidos = new Map<string, string>();
  for (const r of await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id)) {
    if (r.tipoVendidoId !== null) vendidos.set(r.noche, r.tipoVendidoId);
  }
  const nombres = new Map<string, string | null>();
  const nombreDe = async (tipoId: string | null): Promise<string | null> => {
    if (tipoId === null) return null;
    if (!nombres.has(tipoId)) {
      const tipo = await tx.tiposDeHabitacion.porId(contexto.empresaId, tipoId);
      nombres.set(tipoId, tipo?.nombre ?? null);
    }
    return nombres.get(tipoId) ?? null;
  };
  const filas: HabitacionDeLaNoche[] = [];
  for (const noche of dato.noches) {
    const { habitacionId, tipoId } = porNoche.get(noche) ?? { habitacionId: null, tipoId: null };
    filas.push({
      noche,
      habitacionId,
      tipoDeLaHabitacion: await nombreDe(tipoId),
      tipoVendido: await nombreDe(vendidos.get(noche) ?? null),
    });
  }
  return filas;
}
