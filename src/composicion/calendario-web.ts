import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  ocupacionEnPorcentaje,
  type CupoDeLaNoche,
  type EstadoDeEstadia,
} from "../modulos/reservas/publico";
import type { Resultado } from "../primitivas/resultado/resultado";
import { sumarDias } from "../primitivas/tiempo/dias";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import { aRespuestaDeExcepcion, errDelRechazo } from "./a-respuesta";
import { respuestaGenericaDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";
import {
  rangoDelCalendario,
  type PedidoDelCalendario,
  type VistaDelCalendario,
} from "./rango-del-calendario";
import { conError, hoyDe, type DependenciasDeReservasWeb } from "./reservas-web-listas";

/**
 * El «Calendario» de habitaciones de Reservas (maqueta v8 del dueño, 12/12/2026; DEC-RES-041): JUNTA lecturas que ya existen (disponibilidad por tipo y noche, estadías, bloqueos, armados y camas)
 * en la sucursal de trabajo y para UN rango visible, sin ampliar ninguna. Solo lee: no escribe ni audita. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/calendario-web.test.ts`):
 *  - **A demanda y con tope.** Nada se pide sin rango: la semana (7 noches) o el mes (hasta 31) que contiene el día pedido o, sin pedido, el que contiene hoy (`rango-del-calendario.ts`). Hasta
 *    `MAXIMO_DE_TIPOS` tipos y `MAXIMO_DE_HABITACIONES` habitaciones: pasado el tope sale el genérico, nunca una grilla recortada que parezca completa. Sin sondeos ni tareas en segundo plano.
 *  - **Cierra por partes.** La base del calendario es la disponibilidad (`habitaciones.ver`): si no se puede leer no hay calendario y sale el motivo del guard. Cada otra parte exige SU permiso
 *    (estadías `estadias.ver`, bloqueos `bloqueos.ver`, armados `armados.ver`, camas `camas.ver`): si se rechaza, esa parte no sale (`null`, el rechazo queda en el registro) y nada se inventa.
 *  - **La sucursal la pone el servidor** (`sucursalId` llega ya resuelta, nunca del pedido): vacía cierra con el genérico, nunca se asume «todas». La empresa y la persona, también.
 *  - **Nada de más sale.** Lista blanca campo por campo: de una estadía, quién es el titular, sus fechas, su estado, su armado y su cama; ni teléfono, ni documento, ni importe.
 *  - **No ocupan** las estadías canceladas ni las que no se presentaron: ni se piden. Una estadía con cambio de habitación figura en la habitación de hoy.
 */

/** Hasta cuántos tipos y habitaciones se dibujan de una vez. */
export const MAXIMO_DE_TIPOS = 20;
export const MAXIMO_DE_HABITACIONES = 200;

/** Los estados que ocupan la habitación y se dibujan como barra. */
const ESTADOS_QUE_SE_DIBUJAN = [
  "CONFIRMADA",
  "EN_CASA",
  "FINALIZADA",
] as const satisfies readonly EstadoDeEstadia[];
type EstadoQueSeDibuja = (typeof ESTADOS_QUE_SE_DIBUJAN)[number];
const seDibuja = (estado: EstadoDeEstadia): estado is EstadoQueSeDibuja =>
  (ESTADOS_QUE_SE_DIBUJAN as readonly string[]).includes(estado);

/** El cupo de una noche con los nombres de la pantalla: `habitaciones` son las que se ofrecen esa noche. */
export type CupoDelDia = Readonly<{
  habitaciones: number;
  bloqueadas: number;
  habilitadas: number;
  ocupadas: number;
  libres: number;
  ocupacionPorcentaje: number;
}>;

const aCupoDelDia = (c: CupoDeLaNoche): CupoDelDia => ({
  habitaciones: c.total,
  bloqueadas: c.bloqueadas,
  habilitadas: c.habilitadas,
  ocupadas: c.ocupadas,
  libres: c.libres,
  ocupacionPorcentaje: c.ocupacionPorcentaje,
});

export type HabitacionDelCalendario = Readonly<{
  id: string;
  nombre: string;
  /** Los nombres de los armados que admite hoy; `null` si no se pudieron leer (sin `armados.ver`). */
  armados: readonly string[] | null;
}>;

export type TipoDelCalendario = Readonly<{
  id: string;
  nombre: string;
  /** Una entrada por noche visible. */
  cupos: readonly CupoDelDia[];
  habitaciones: readonly HabitacionDelCalendario[];
}>;

export type EstadiaDelCalendario = Readonly<{
  id: string;
  /** La reserva de la que forma parte; `null` en una estadía suelta. */
  reservaId: string | null;
  habitacionId: string;
  /** El titular. */
  huesped: string;
  estado: EstadoQueSeDibuja;
  /** La primera noche y el primer día libre otra vez (`aaaa-mm-dd`). */
  entrada: string;
  salida: string;
  noches: number;
  /** El nombre del armado y de la cama elegidos; `null` si no se eligió o no se pudo leer. */
  armado: string | null;
  cama: string | null;
}>;

export type BloqueoDelCalendario = Readonly<{
  id: string;
  habitacionId: string;
  /** Las noches que bloquea (`[desde, hasta)`), ya sin las que se levantaron. */
  desde: string;
  hasta: string;
  /** `HH:MM` de Argentina; `null` si es por noches o si se levantó (su fin ya no rige). Con hora, `desde` y `hasta` pueden ser el mismo día (ninguna noche). */
  horaDesde: string | null;
  horaHasta: string | null;
  sinFin: boolean;
  motivo: string;
}>;

/** Lo que pasa hoy, con independencia del rango visible: el cupo de la noche de hoy y cuántas estadías llegan, salen o están en la casa. */
export type DeHoyParaLaPantalla = Readonly<{
  totales: CupoDelDia;
  tipos: readonly Readonly<{ id: string; nombre: string; cupo: CupoDelDia }>[];
  /** `null` si no se pudieron leer las estadías. */
  llegadas: number | null;
  salidas: number | null;
  enLaCasa: number | null;
}>;

export type CalendarioParaLaPantalla = Readonly<{
  hoy: string;
  vista: VistaDelCalendario;
  /** La primera noche visible y el primer día que ya no se ve (`aaaa-mm-dd`). */
  desde: string;
  hasta: string;
  /** El `desde` de la vista anterior y de la siguiente. */
  anterior: string;
  siguiente: string;
  noches: readonly string[];
  /** Todo el hotel, noche por noche. */
  totales: readonly CupoDelDia[];
  tipos: readonly TipoDelCalendario[];
  deHoy: DeHoyParaLaPantalla;
  /** `null` si la persona no puede ver las estadías. */
  estadias: readonly EstadiaDelCalendario[] | null;
  /** `null` si la persona no puede ver los bloqueos. */
  bloqueos: readonly BloqueoDelCalendario[] | null;
}>;

/** La suma de los cupos de varios tipos en una noche (todo el hotel). */
function sumarCupos(cupos: readonly CupoDelDia[]): CupoDelDia {
  const suma = cupos.reduce(
    (a, c) => ({
      habitaciones: a.habitaciones + c.habitaciones,
      bloqueadas: a.bloqueadas + c.bloqueadas,
      habilitadas: a.habilitadas + c.habilitadas,
      ocupadas: a.ocupadas + c.ocupadas,
      libres: a.libres + c.libres,
    }),
    { habitaciones: 0, bloqueadas: 0, habilitadas: 0, ocupadas: 0, libres: 0 },
  );
  return { ...suma, ocupacionPorcentaje: ocupacionEnPorcentaje(suma.ocupadas, suma.habilitadas) };
}

const totalesPorNoche = (tipos: readonly TipoDelCalendario[], cantidad: number) =>
  Array.from({ length: cantidad }, (_, i) =>
    sumarCupos(tipos.flatMap((t) => (t.cupos[i] === undefined ? [] : [t.cupos[i]]))),
  );

/** Una lectura de una parte opcional: con éxito, su valor; rechazada, `null` (el motivo queda en el registro) y nada se inventa. */
export async function parte<T>(
  d: DependenciasDeReservasWeb,
  leer: () => Promise<Resultado<T, unknown>>,
): Promise<T | null> {
  const lectura = await leer();
  if (lectura.ok) return lectura.valor;
  errDelRechazo(d.respuesta, "reservas", lectura.error, traducirErrorDeReservas);
  return null;
}

const diaSiguiente = (fecha: string): string | null => {
  const civil = fechaCivilDesdeTexto(fecha);
  const siguiente = civil.ok ? sumarDias(civil.valor, 1) : civil;
  return siguiente.ok ? siguiente.valor : null;
};

/** Cuántas estadías llegan, salen o están en la casa en `hoy` (las que ocupan: confirmadas, en la casa y finalizadas). */
function contarElDia(estadias: readonly EstadiaDelCalendario[], hoy: string) {
  return {
    llegadas: estadias.filter((e) => e.entrada === hoy).length,
    salidas: estadias.filter((e) => e.salida === hoy).length,
    enLaCasa: estadias.filter((e) => e.estado === "EN_CASA").length,
  };
}

/** Los bloqueos vigentes y levantados con las noches que de verdad bloquean (las ya levantadas, fuera) que tocan el rango. */
function bloqueosDelRango(
  filas: readonly Readonly<{
    bloqueo: Readonly<{
      id: string;
      habitacionId: string;
      desde: string;
      hasta: string;
      horaDesde: string | null;
      horaHasta: string | null;
      sinFin: boolean;
      motivo: string;
      levantadoDesde: string | null;
    }>;
  }>[],
  desde: string,
  hasta: string,
): readonly BloqueoDelCalendario[] {
  return filas.flatMap(({ bloqueo: b }) => {
    const fin =
      b.levantadoDesde !== null && b.levantadoDesde < b.hasta ? b.levantadoDesde : b.hasta;
    // Uno de horas dentro del mismo día no tapa ninguna noche y también se entrega, si no se levantó: su hora se dice aparte.
    const sinNoches = b.horaDesde !== null && b.levantadoDesde === null && fin === b.desde;
    return (fin > b.desde || sinNoches) && b.desde < hasta && fin >= desde
      ? [
          {
            id: b.id,
            habitacionId: b.habitacionId,
            desde: b.desde,
            hasta: fin,
            horaDesde: b.levantadoDesde === null ? b.horaDesde : null,
            horaHasta: b.levantadoDesde === null ? b.horaHasta : null,
            sinFin: b.levantadoDesde === null && b.sinFin,
            motivo: b.motivo,
          },
        ]
      : [];
  });
}

/**
 * El calendario de la sucursal para el rango pedido (la semana o el mes que contiene el día pedido; sin pedido, el de hoy). Es una LECTURA: no escribe ni audita. Sin sucursal, el genérico.
 * Las estadías de ayer a mañana se piden aparte solo si el rango no las cubre, para que «Llegadas hoy», «Salidas hoy» y «En la casa» valgan siempre para hoy.
 */
export async function verElCalendario(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  pedido: PedidoDelCalendario,
): Promise<Respuesta<CalendarioParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoyTexto = hoyDe(contexto);
  if (!hoyTexto.ok) return conError(hoyTexto.error, d);
  const hoy = fechaCivilDesdeTexto(hoyTexto.valor);
  if (!hoy.ok) return conError(hoy.error, d);
  const rango = rangoDelCalendario(hoy.valor, pedido);
  if (!rango.ok) return conError(rango.error, d);
  const { desde, hasta, noches } = rango.valor;
  try {
    const consultas = d.consultas();
    const cupos = await consultas.disponibilidad(contexto, { sucursalId, desde, hasta });
    if (!cupos.ok) return conError(cupos.error, d);
    if (cupos.valor.tipos.length > MAXIMO_DE_TIPOS) return respuestaGenericaDeReservas();
    const [armados, camas, admitidos] = [
      await parte(d, () => consultas.listarArmados(contexto, { incluirInactivos: true })),
      await parte(d, () => consultas.listarCamas(contexto, { incluirInactivos: true })),
      await parte(d, () => consultas.armadosDeLasHabitaciones(contexto, { sucursalId })),
    ];
    const nombreDelArmado = new Map((armados ?? []).map((a) => [a.armado.id, a.armado.nombre]));
    const nombreDeLaCama = new Map((camas ?? []).map((c) => [c.id, c.nombre]));
    const activos = new Set((armados ?? []).filter((a) => a.armado.activo).map((a) => a.armado.id));
    const armadosDe = (habitacionId: string): readonly string[] | null =>
      armados === null || admitidos === null
        ? null
        : admitidos
            .filter((a) => a.habitacionId === habitacionId && a.activa && activos.has(a.armadoId))
            .map((a) => nombreDelArmado.get(a.armadoId) ?? "");
    const tipos: TipoDelCalendario[] = [];
    for (const t of cupos.valor.tipos) {
      const filas = await consultas.disponibilidad(contexto, {
        sucursalId,
        desde,
        hasta,
        tipoId: t.tipo.id,
      });
      if (!filas.ok) return conError(filas.error, d);
      tipos.push({
        id: t.tipo.id,
        nombre: t.tipo.nombre,
        cupos: t.porNoche.map(aCupoDelDia),
        habitaciones: (filas.valor.habitaciones ?? []).map((h) => ({
          id: h.id,
          nombre: h.nombre,
          armados: armadosDe(h.id),
        })),
      });
    }
    if (tipos.reduce((n, t) => n + t.habitaciones.length, 0) > MAXIMO_DE_HABITACIONES) {
      return respuestaGenericaDeReservas();
    }
    const aEstadia = (f: Readonly<{ estadia: EstadiaDeLaListaPlana }>): EstadiaDelCalendario[] =>
      seDibuja(f.estadia.estado)
        ? [
            {
              id: f.estadia.id,
              reservaId: f.estadia.reservaId,
              habitacionId: f.estadia.habitacionId,
              huesped: f.estadia.titular,
              estado: f.estadia.estado,
              entrada: f.estadia.entrada,
              salida: f.estadia.salida,
              noches: f.estadia.noches,
              armado:
                f.estadia.armadoId === null
                  ? null
                  : (nombreDelArmado.get(f.estadia.armadoId) ?? null),
              cama:
                f.estadia.camaId === null ? null : (nombreDeLaCama.get(f.estadia.camaId) ?? null),
            },
          ]
        : [];
    const pedirEstadias = (desdeE: string, hastaE: string) =>
      parte(d, () =>
        consultas.listarEstadias(contexto, {
          sucursalId,
          estados: ESTADOS_QUE_SE_DIBUJAN,
          desde: desdeE,
          hasta: hastaE,
        }),
      );
    // Desde un día antes: la barra de quien se va por la mañana del primer día visible también se dibuja.
    const unDiaAntes = sumarDias(desde, -1);
    const desdeDeLasEstadias = unDiaAntes.ok ? unDiaAntes.valor : desde;
    const estadiasCrudas = await pedirEstadias(desdeDeLasEstadias, hasta);
    const estadias = estadiasCrudas === null ? null : estadiasCrudas.flatMap(aEstadia);
    // Hoy: del cupo del rango si hoy se ve; si no, de una lectura aparte de solo esa noche (lo mismo que se pide, nunca más).
    const manana = diaSiguiente(hoy.valor);
    if (manana === null) return respuestaGenericaDeReservas();
    const ayer = sumarDias(hoy.valor, -1);
    const estadiasDeHoy =
      estadias === null || !ayer.ok
        ? null
        : desdeDeLasEstadias <= ayer.valor && hasta >= manana
          ? estadias
          : ((await pedirEstadias(ayer.valor, manana))?.flatMap(aEstadia) ?? null);
    const indiceDeHoy = noches.indexOf(hoy.valor);
    let cuposDeHoy: readonly Readonly<{ id: string; nombre: string; cupo: CupoDelDia }>[];
    if (indiceDeHoy >= 0) {
      cuposDeHoy = tipos.flatMap((t) => {
        const cupo = t.cupos[indiceDeHoy];
        return cupo === undefined ? [] : [{ id: t.id, nombre: t.nombre, cupo }];
      });
    } else {
      const soloHoy = await consultas.disponibilidad(contexto, {
        sucursalId,
        desde: hoy.valor,
        hasta: manana,
      });
      if (!soloHoy.ok) return conError(soloHoy.error, d);
      cuposDeHoy = soloHoy.valor.tipos.flatMap((t) => {
        const cupo = t.porNoche[0];
        return cupo === undefined
          ? []
          : [{ id: t.tipo.id, nombre: t.tipo.nombre, cupo: aCupoDelDia(cupo) }];
      });
    }
    const bloqueos = await parte(d, () =>
      consultas.listarBloqueos(contexto, { sucursalId, incluirLevantados: true }),
    );
    return {
      ok: true,
      dato: {
        hoy: hoy.valor,
        vista: rango.valor.vista,
        desde,
        hasta,
        anterior: rango.valor.anterior,
        siguiente: rango.valor.siguiente,
        noches,
        totales: totalesPorNoche(tipos, noches.length),
        tipos,
        deHoy: {
          totales: sumarCupos(cuposDeHoy.map((t) => t.cupo)),
          tipos: cuposDeHoy,
          ...(estadiasDeHoy === null
            ? { llegadas: null, salidas: null, enLaCasa: null }
            : contarElDia(estadiasDeHoy, hoy.valor)),
        },
        estadias,
        bloqueos: bloqueos === null ? null : bloqueosDelRango(bloqueos, desde, hasta),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

type EstadiaDeLaListaPlana = Readonly<{
  id: string;
  reservaId: string | null;
  habitacionId: string;
  titular: string;
  estado: EstadoDeEstadia;
  entrada: string;
  salida: string;
  noches: number;
  armadoId: string | null;
  camaId: string | null;
}>;
