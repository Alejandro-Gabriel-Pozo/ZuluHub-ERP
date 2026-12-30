import type { ContextoOperativo } from "../../../contexto/contexto";
import { vigenteYProxima } from "../dominio/vigencia";
import type { DatosDelRenglon } from "../persistencia/repositorio-de-precio";
import type { TxDeReservas } from "./contrato";

export type HabitacionYTipo = Readonly<{ habitacionId: string | null; tipoId: string | null }>;

/**
 * En qué habitación se ocupa cada noche y de qué TIPO era esa habitación esa noche (sale de la ocupación vigente y de la asignación de tipo que regía). Sin ocupación, las dos van en `null`: no se
 * adivinan. Es la única regla de «qué habitación y tipo tiene una noche».
 */
export async function habitacionYTipoPorNoche(
  tx: Pick<TxDeReservas, "estadias" | "habitaciones">,
  contexto: ContextoOperativo,
  estadiaId: string,
  noches: readonly string[],
): Promise<ReadonlyMap<string, HabitacionYTipo>> {
  const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, estadiaId);
  const habitaciones = [...new Set(tramos.map((t) => t.habitacionId))];
  const asignaciones = await tx.habitaciones.tiposDe(contexto.empresaId, habitaciones);
  return new Map(
    noches.map((noche) => {
      // `[desde, hasta)`: la noche del día de salida ya no es de ese tramo.
      const habitacionId =
        tramos.find((t) => t.desde <= noche && noche < t.hasta)?.habitacionId ?? null;
      const asignada =
        habitacionId === null
          ? null
          : vigenteYProxima(
              asignaciones.filter((a) => a.habitacionId === habitacionId),
              noche,
            ).vigente;
      return [noche, { habitacionId, tipoId: asignada?.tipoId ?? null }];
    }),
  );
}

/**
 * Los renglones de noches NUEVAS con su tipo vendido (DEC-RES-132): el que traen (una copia de otra noche conserva el de su venta) y, si no traen, el de la habitación de esa noche. Los que
 * reemplazan o recuperan un renglón NO pasan por acá: conservan el suyo, también si está vacío (las noches viejas no se completan solas).
 */
export async function conElTipoVendido(
  tx: Pick<TxDeReservas, "estadias" | "habitaciones">,
  contexto: ContextoOperativo,
  estadiaId: string,
  renglones: readonly DatosDelRenglon[],
): Promise<readonly DatosDelRenglon[]> {
  const sinTipo = [
    ...new Set(renglones.filter((r) => r.tipoVendidoId === null).map((r) => r.noche)),
  ];
  if (sinTipo.length === 0) return renglones;
  const tipos = await habitacionYTipoPorNoche(tx, contexto, estadiaId, sinTipo);
  return renglones.map((r) =>
    r.tipoVendidoId === null ? { ...r, tipoVendidoId: tipos.get(r.noche)?.tipoId ?? null } : r,
  );
}
