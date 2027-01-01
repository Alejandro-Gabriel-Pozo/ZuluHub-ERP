import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { minutosDelDia, type HoraDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDelModulo, horaDelModulo, ULTIMA_FECHA } from "./habitaciones";

/**
 * Las reglas puras de los bloqueos de habitación (Reservas; migraciones 0172 y 0367). Un bloqueo saca UNA habitación de la venta durante las noches `[desde, hasta)`: la noche del día `hasta` NO se
 * bloquea (es el primer día libre otra vez). Además puede tener HORA (de `desde` a `hasta`, y entonces `hasta` puede ser el mismo día: ninguna noche) o no tener FIN (`hasta` es el tope del módulo) (DEC-RES-175). Cada límite vive acá una vez y la base lo repite (`bloqueo_fechas_ck`); `reservas-bloqueos-migracion.test.ts` compara los dos. Sin reloj, sin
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

/** El «hasta» que se guarda para un bloqueo sin fecha de fin: el tope del módulo. */
export const HASTA_SIN_FIN = ULTIMA_FECHA;

/** Cuándo bloquea: las dos fechas, las horas si las tiene (de Argentina) y si no tiene fin. */
export type HorarioDelBloqueo = Readonly<{
  desde: FechaCivil;
  hasta: FechaCivil;
  horaDesde: HoraDelDia | null;
  horaHasta: HoraDelDia | null;
  sinFin: boolean;
}>;

/** Tiene hora o no tiene fin: lo que, además de las noches, vale en un momento preciso. */
export const esPorHora = (b: Readonly<{ horaDesde: string | null; sinFin: boolean }>): boolean =>
  b.sinFin || b.horaDesde !== null;

const instante = (fecha: string, hora: string | null): number =>
  inicioDelDiaEnArgentina(fecha).getTime() +
  (hora === null ? 0 : minutosDelDia(hora as HoraDelDia) * 60_000);

type Tramo = Readonly<{
  desde: string;
  hasta: string;
  horaDesde: string | null;
  horaHasta: string | null;
  sinFin: boolean;
}>;

/** El tramo en instantes de un bloqueo con hora o sin fin: `[inicio, fin)`, `fin` `null` si no termina. */
export const instantesDelBloqueo = (b: Tramo): Readonly<{ inicio: Date; fin: Date | null }> => ({
  inicio: new Date(instante(b.desde, b.horaDesde)),
  fin: b.sinFin ? null : new Date(instante(b.hasta, b.horaHasta)),
});

/** Ya pasó su fin. Por noches, el día `hasta`; con hora, la hora exacta (a las 16:00 uno «hasta las 16:00» ya terminó); sin fin, nunca. */
export function terminado(b: Tramo, hoy: string, ahora: Date): boolean {
  if (b.sinFin) return false;
  if (b.horaHasta === null) return b.hasta <= hoy;
  return ahora.getTime() >= instante(b.hasta, b.horaHasta);
}

/** Si un bloqueo con hora o sin fin, sin levantar, está vigente en `ahora`: `[inicio, fin)`. */
export function bloqueaAhora(b: Tramo, ahora: Date): boolean {
  const t = ahora.getTime();
  return (
    esPorHora(b) &&
    t >= instante(b.desde, b.horaDesde) &&
    (b.sinFin || t < instante(b.hasta, b.horaHasta))
  );
}

/** Cómo está, al registrar una entrada, uno de hora o sin fin: solo `EN_CURSO` la impide. */
export type EstadoAlEntrar = "EN_CURSO" | "TERMINADO" | "PROGRAMADO";

export function estadoAlEntrar(b: Tramo, hoy: string, ahora: Date): EstadoAlEntrar {
  if (bloqueaAhora(b, ahora)) return "EN_CURSO";
  return terminado(b, hoy, ahora) ? "TERMINADO" : "PROGRAMADO";
}

export type PedidoDeHorario = Readonly<{
  desde: unknown;
  hasta?: unknown;
  horaDesde?: unknown;
  horaHasta?: unknown;
  sinFin?: unknown;
}>;

type ErrorDeHorario =
  "FECHA_INVALIDA" | "HORA_INVALIDA" | "RANGO_DE_NOCHES_INVALIDO" | "FECHA_EN_EL_PASADO";

const vacio = (v: unknown): boolean => v === undefined || v === null || v === "";

/**
 * El pedido de un bloqueo, en una de sus tres formas: por noches (`nochesDelBloqueo`), con las DOS horas (puede empezar y terminar el mismo día), o sin fin (sin `hasta` ni hora de fin; la de
 * inicio es opcional). Por noches y sin fin no se carga nada anterior a hoy; con hora, lo que no se carga es un horario que ya terminó.
 */
export function horarioDelBloqueo(
  pedido: PedidoDeHorario,
  hoy: FechaCivil,
  ahora: Date,
): Resultado<HorarioDelBloqueo & Readonly<{ noches: number }>, ErrorDeHorario> {
  if (pedido.sinFin !== undefined && typeof pedido.sinFin !== "boolean") {
    return err("RANGO_DE_NOCHES_INVALIDO");
  }
  const sinFin = pedido.sinFin === true;
  const horas: (HoraDelDia | null)[] = [];
  for (const valor of [pedido.horaDesde, pedido.horaHasta]) {
    if (vacio(valor)) {
      horas.push(null);
      continue;
    }
    const hora = horaDelModulo(valor);
    if (!hora.ok) return hora;
    horas.push(hora.valor);
  }
  const [horaDesde = null, horaHasta = null] = horas;

  if (!sinFin && horaDesde === null && horaHasta === null) {
    const porNoches = nochesDelBloqueo(pedido.desde, pedido.hasta, hoy);
    return porNoches.ok ? ok({ ...porNoches.valor, horaDesde, horaHasta, sinFin }) : porNoches;
  }
  const desde = fechaDelModulo(pedido.desde);
  if (!desde.ok) return desde;
  if (sinFin) {
    if (!vacio(pedido.hasta) || horaHasta !== null || desde.valor >= HASTA_SIN_FIN) {
      return err("RANGO_DE_NOCHES_INVALIDO");
    }
    if (desde.valor < hoy) return err("FECHA_EN_EL_PASADO");
    return ok({
      desde: desde.valor,
      hasta: HASTA_SIN_FIN,
      horaDesde,
      horaHasta,
      sinFin,
      noches: diasEntre(desde.valor, HASTA_SIN_FIN),
    });
  }
  if (horaDesde === null || horaHasta === null) return err("HORA_INVALIDA");
  const hasta = fechaDelModulo(pedido.hasta);
  if (!hasta.ok) return hasta;
  const noches = diasEntre(desde.valor, hasta.valor);
  if (
    noches < 0 ||
    noches > MAXIMO_DE_NOCHES_DE_UN_BLOQUEO ||
    (noches === 0 && horaHasta <= horaDesde)
  ) {
    return err("RANGO_DE_NOCHES_INVALIDO");
  }
  const horario = { desde: desde.valor, hasta: hasta.valor, horaDesde, horaHasta, sinFin };
  // Lo que tiene que ser futuro es el FIN: a las 16:20 se carga uno que arranca a las 16:00 (renovar a continuación). El inicio puede ser de ayer (pasada la medianoche), no de antes.
  const ayer = sumarDiasCiviles(hoy, -1);
  if (!ayer.ok || desde.valor < ayer.valor || terminado(horario, hoy, ahora)) {
    return err("FECHA_EN_EL_PASADO");
  }
  return ok({ ...horario, noches });
}

/**
 * Desde qué noche queda libre un bloqueo que se levanta ahora; `null` si ya terminó. Por noches, `levantadoDesdeDe`. Con hora o sin fin: desde hoy (o desde `desde`), que puede ser igual a
 * `hasta` cuando no tiene más noches que sacar.
 */
export function desdeCuandoSeLevanta(b: Tramo, hoy: FechaCivil, ahora: Date): FechaCivil | null {
  if (!esPorHora(b)) return levantadoDesdeDe(hoy, b.desde as FechaCivil, b.hasta as FechaCivil);
  if (terminado(b, hoy, ahora)) return null;
  return hoy > b.desde ? hoy : (b.desde as FechaCivil);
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
