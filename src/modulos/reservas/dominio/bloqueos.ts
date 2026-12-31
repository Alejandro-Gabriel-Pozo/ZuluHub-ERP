import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDelModulo } from "./habitaciones";

/**
 * Las reglas puras de los bloqueos de habitación (Reservas; migración 0172). Un bloqueo saca UNA habitación de la venta durante las noches `[desde, hasta)`: la noche del día `hasta` NO se
 * bloquea (es el primer día libre otra vez). Cada límite vive acá una vez y la base lo repite (`bloqueo_fechas_ck`); `reservas-bloqueos-migracion.test.ts` compara los dos. Sin reloj, sin
 * azar y sin I/O: el «hoy» entra como dato.
 */

/** Cuántas noches seguidas puede cubrir un bloqueo (el mismo tope de `bloqueo_fechas_ck`). */
export const MAXIMO_DE_NOCHES_DE_UN_BLOQUEO = 366;

/** Los días civiles entre dos fechas (`hasta` − `desde`): aritmética del calendario, sin horario de verano ni zona. */
export function diasEntre(desde: FechaCivil, hasta: FechaCivil): number {
  const marca = (f: string): number => {
    const [anio, mes, dia] = f.split("-").map(Number) as [number, number, number];
    const d = new Date(0);
    d.setUTCFullYear(anio, mes - 1, dia);
    return d.getTime();
  };
  return Math.round((marca(hasta) - marca(desde)) / 86_400_000);
}

export type NochesDelBloqueo = Readonly<{ desde: FechaCivil; hasta: FechaCivil; noches: number }>;

/**
 * El rango pedido: dos fechas del módulo, `hasta` posterior a `desde` (al menos una noche), hasta `MAXIMO_DE_NOCHES_DE_UN_BLOQUEO` noches, y NO una noche anterior a hoy
 * (`FECHA_EN_EL_PASADO`: lo que ya pasó no se bloquea).
 */
export function nochesDelBloqueo(
  desde: unknown,
  hasta: unknown,
  hoy: FechaCivil,
): Resultado<
  NochesDelBloqueo,
  "FECHA_INVALIDA" | "RANGO_DE_NOCHES_INVALIDO" | "FECHA_EN_EL_PASADO"
> {
  const d = fechaDelModulo(desde);
  if (!d.ok) return d;
  const h = fechaDelModulo(hasta);
  if (!h.ok) return h;
  const noches = diasEntre(d.valor, h.valor);
  if (noches < 1 || noches > MAXIMO_DE_NOCHES_DE_UN_BLOQUEO) return err("RANGO_DE_NOCHES_INVALIDO");
  if (d.valor < hoy) return err("FECHA_EN_EL_PASADO");
  return ok({ desde: d.valor, hasta: h.valor, noches });
}

/**
 * Desde cuándo queda libre un bloqueo que se levanta hoy: desde hoy, o desde su primera noche si todavía no empezó. Las noches ya pasadas quedan bloqueadas (decisión del dueño,
 * 12/12/2026). `null` si ya no queda nada por levantar (`hasta` es hoy o ya pasó).
 */
export function levantadoDesdeDe(
  hoy: FechaCivil,
  desde: FechaCivil,
  hasta: FechaCivil,
): FechaCivil | null {
  if (hasta <= hoy) return null;
  // Stryker disable next-line EqualityOperator: equivalente; con `hoy` igual a `desde` las dos ramas dan la misma fecha.
  return hoy > desde ? hoy : desde;
}

/** Las noches que efectivamente ocupa un bloqueo: hasta que se levantó, o hasta su `hasta`. `null` si no ocupa ninguna (se levantó antes de empezar). */
export function nochesEfectivas(
  desde: FechaCivil,
  hasta: FechaCivil,
  levantadoDesde: FechaCivil | null,
): Readonly<{ desde: FechaCivil; hasta: FechaCivil }> | null {
  const fin = levantadoDesde ?? hasta;
  return fin > desde ? { desde, hasta: fin } : null;
}

/** Noches `[desde, hasta)` en una habitación; `bajoBloqueoId` dice bajo qué bloqueo conviven (0314), `null` si ninguno. */
export type TramoDeNoches = Readonly<{
  habitacionId: string;
  desde: string;
  hasta: string;
  bajoBloqueoId: string | null;
}>;

/** Parte cada tramo por el rango `[desde, hasta)`: lo de adentro queda con `bloqueoId` y lo de afuera, como estaba. No agrega ni quita noches. */
export function marcarNoches(
  tramos: readonly TramoDeNoches[],
  rango: Readonly<{ desde: string; hasta: string }>,
  bloqueoId: string | null,
): readonly TramoDeNoches[] {
  return tramos.flatMap((t) => {
    const desde = t.desde > rango.desde ? t.desde : rango.desde;
    const hasta = t.hasta < rango.hasta ? t.hasta : rango.hasta;
    if (desde >= hasta) return [t];
    const partes: TramoDeNoches[] = [];
    if (t.desde < desde) partes.push({ ...t, hasta: desde });
    partes.push({ ...t, desde, hasta, bajoBloqueoId: bloqueoId });
    if (hasta < t.hasta) partes.push({ ...t, desde: hasta });
    return partes;
  });
}

/**
 * Lo que se vuelve a ocupar conserva las marcas de las noches que la estadía YA tenía en esa habitación: reprogramar o salir antes no la saca de «Para resolver», y una noche bloqueada que no
 * tenía queda sin marca (la base la rechaza).
 */
export function conservarLasMarcas(
  nuevos: readonly TramoDeNoches[],
  previos: readonly TramoDeNoches[],
): readonly TramoDeNoches[] {
  return previos
    .filter((p) => p.bajoBloqueoId !== null)
    .reduce(
      (tramos, p) =>
        tramos.flatMap((t) =>
          t.habitacionId === p.habitacionId ? marcarNoches([t], p, p.bajoBloqueoId) : [t],
        ),
      nuevos,
    );
}

/** Los tramos como se muestran: seguidos en la misma habitación son uno (la marca de bloqueo los parte solo por dentro). Entran en orden de `desde`. */
export function unirTramos(
  tramos: readonly TramoDeNoches[],
): readonly Readonly<{ habitacionId: string; desde: string; hasta: string }>[] {
  const unidos: { habitacionId: string; desde: string; hasta: string }[] = [];
  for (const t of tramos) {
    const ultimo = unidos.at(-1);
    if (ultimo !== undefined && ultimo.habitacionId === t.habitacionId && ultimo.hasta === t.desde)
      ultimo.hasta = t.hasta;
    else unidos.push({ habitacionId: t.habitacionId, desde: t.desde, hasta: t.hasta });
  }
  return unidos;
}
