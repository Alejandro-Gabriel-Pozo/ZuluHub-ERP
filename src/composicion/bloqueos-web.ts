import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { sumarDiasCiviles, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import { instanteIsoEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import type { BloqueoParaLaLista } from "../modulos/reservas/publico";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import {
  leerElPedidoDeCambiarDeHabitacion,
  leerElPedidoDeCrearBloqueo,
  leerElPedidoDeUnBloqueo,
} from "./entradas-de-bloqueos";
import {
  accionDeReservas,
  respuestaGenericaDeReservas,
  traducirErrorAlBloquearPorHoras,
  traducirErrorAlModificarLaEstadia,
  traducirErrorDeReservas,
} from "./errores-de-reservas";
import {
  bloqueosDeLaSucursal,
  conError,
  hoyDe,
  type DependenciasDeReservasWeb,
} from "./reservas-web-listas";
import {
  esBloqueoDeLaSucursal,
  esHabitacionDeLaSucursal,
  siEsDeLaSucursal,
} from "./reservas-web-pertenencia";

/**
 * La pantalla «Bloqueos» de Reservas (maqueta v6/v7 del dueño, 12/12/2026; DEC-RES-032): los bloqueos de la sucursal de trabajo (vigentes y levantados), bloquear una habitación por noches y
 * levantar un bloqueo desde hoy. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `reservas-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/bloqueos-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta** (`bloqueos.*`). Acá no se decide ningún permiso: con el módulo en desarrollo, sin el permiso o sin el módulo sale el motivo del guard.
 *  - **La sucursal la pone el servidor** (`sucursalId` llega ya resuelta, nunca del pedido): vacía cierra con el genérico, nunca se asume «todas». Una habitación o un bloqueo que no es de esa
 *    sucursal es indistinguible de uno que no existe: el genérico.
 *  - **Repetir no duplica.** Bloquear lleva la clave de creación que fijó la página (la misma otra vez devuelve lo ya cargado); levantar uno ya levantado devuelve `yaEstaba`.
 *  - **Nada de más sale.** Lista blanca campo por campo. Todo resultado sale por el camino común (`aRespuesta`, ADR-016, con `traducirErrorDeReservas`).
 */

export type BloqueoParaLaPantalla = Readonly<{
  id: string;
  habitacionId: string;
  /** El nombre de la habitación bloqueada. */
  habitacion: string;
  /** La primera noche bloqueada (`aaaa-mm-dd`). */
  desde: string;
  /** El primer día libre otra vez (`aaaa-mm-dd`). */
  hasta: string;
  /** `HH:MM` de Argentina; `null` si es por noches. */
  horaDesde: string | null;
  horaHasta: string | null;
  /** Sin fecha de fin: `hasta` y `noches` no dicen nada. */
  sinFin: boolean;
  noches: number;
  motivo: string;
  estado: "VIGENTE" | "LEVANTADO";
  /** Desde cuándo quedó libre (`aaaa-mm-dd`); `null` si no se levantó. */
  levantadoDesde: string | null;
}>;

/** `hoy`: el día de negocio de Argentina; `habitaciones`: las que hoy se ofrecen, para elegir al bloquear. */
export type BloqueosParaLaPantalla = Readonly<{
  hoy: string;
  /** Desde qué día puede empezar uno por horas (pasada la medianoche). */
  ayer: string;
  /** Ahora en Argentina, `aaaa-mm-ddThh:mm`: dice si un bloqueo por horas ya empezó. */
  ahora: string;
  bloqueos: readonly BloqueoParaLaPantalla[];
  habitaciones: readonly Readonly<{ id: string; nombre: string }>[];
  /** Las reservas abiertas desde hoy, para decir cuáles caen en las noches elegidas; vacío si la persona no puede ver las estadías. */
  reservas: readonly Readonly<{
    id: string;
    habitacionId: string;
    titular: string;
    desde: string;
    hasta: string;
    /** Cuándo está en la habitación (`aaaa-mm-ddThh:mm`, con las horas de la habitación), para los bloqueos por horas; `desde` `null` si ya entró. */
    presente: Readonly<{ desde: string | null; hasta: string }>;
  }>[];
  /** Con noches bajo un bloqueo; vacío si no hay o si la persona no puede verlas. */
  paraResolver: readonly Readonly<{
    estadiaId: string;
    reservaId: string | null;
    titular: string;
    habitacion: string;
    desde: string;
    hasta: string;
    /** Para cambiarla de habitación: la versión que se ve y las libres del mismo tipo; `null` si ya no está abierta. */
    cambio: Readonly<{
      versionEsperada: number;
      libres: readonly Readonly<{ id: string; nombre: string }>[];
    }> | null;
  }>[];
}>;

const aBloqueo = (f: BloqueoParaLaLista): BloqueoParaLaPantalla => ({
  id: f.bloqueo.id,
  habitacionId: f.bloqueo.habitacionId,
  habitacion: f.bloqueo.habitacion,
  desde: f.bloqueo.desde,
  hasta: f.bloqueo.hasta,
  horaDesde: f.bloqueo.horaDesde,
  horaHasta: f.bloqueo.horaHasta,
  sinFin: f.bloqueo.sinFin,
  noches: f.bloqueo.noches,
  motivo: f.bloqueo.motivo,
  // Esta lista no pide los terminados; cuando la pantalla los muestre, se suma el estado acá.
  estado: f.estado === "LEVANTADO" ? "LEVANTADO" : "VIGENTE",
  levantadoDesde: f.bloqueo.levantadoDesde,
});

/** Los bloqueos de la sucursal (vigentes y levantados, en orden) y las habitaciones que hoy se ofrecen. Es una LECTURA: no escribe ni audita. Sin sucursal, el genérico. */
export async function verLosBloqueos(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<BloqueosParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoy = hoyDe(contexto);
  if (!hoy.ok) return conError(hoy.error, d);
  // Dos días atrás: un bloqueo por horas puede empezar ayer, y quien sale ayer u hoy todavía puede estar a esa hora.
  const ayer = sumarDiasCiviles(hoy.valor as FechaCivil, -1);
  const anteayer = sumarDiasCiviles(hoy.valor as FechaCivil, -2);
  if (!ayer.ok || !anteayer.ok) return respuestaGenericaDeReservas();
  try {
    const bloqueos = await bloqueosDeLaSucursal(d, contexto, sucursalId);
    if (!bloqueos.ok) return conError(bloqueos.error, d);
    const habitaciones = await d
      .consultas()
      .listarHabitaciones(contexto, { sucursalId, incluirDadasDeBaja: false });
    if (!habitaciones.ok) return conError(habitaciones.error, d);
    // Lo de las estadías es una parte aparte: sin `estadias.ver` la pantalla de bloqueos sale igual, sin ella (el servidor sigue exigiendo aceptar las reservas al bloquear).
    const abiertas = await d.consultas().listarEstadias(contexto, {
      sucursalId,
      estados: ["CONFIRMADA", "EN_CASA"],
      desde: anteayer.valor,
    });
    const paraResolver = await d.consultas().listarParaResolver(contexto, { sucursalId });
    const abiertasVistas = abiertas.ok ? abiertas.valor.map((f) => f.estadia) : [];
    const tipoDe = new Map(
      habitaciones.valor.map((h) => [h.habitacion.id, h.tipo?.tipoId ?? null]),
    );
    const habitacionDe = new Map(habitaciones.valor.map((h) => [h.habitacion.id, h.habitacion]));
    /** La misma regla que `presentesEntre` (el servidor vuelve a decidir al bloquear). */
    const presenteDe = (e: (typeof abiertasVistas)[number]) => {
      const h = habitacionDe.get(e.habitacionId);
      return {
        desde: e.estado === "EN_CASA" ? null : `${e.entrada}T${h?.horaEntrada ?? "00:00"}`,
        hasta: `${e.salida}T${h?.horaSalida ?? "23:59"}`,
      };
    };
    const vigentes = bloqueos.valor.map(aBloqueo).filter((b) => b.estado === "VIGENTE");
    /** Las del mismo tipo que hoy se ven libres en esas noches (el servidor vuelve a decidir al cambiar). */
    const libresPara = (e: (typeof abiertasVistas)[number]) => {
      const desde = e.entrada > hoy.valor ? e.entrada : hoy.valor;
      const tipo = tipoDe.get(e.habitacionId) ?? null;
      const toca = (o: Readonly<{ desde: string; hasta: string }>) =>
        o.desde < e.salida && desde < o.hasta;
      return habitaciones.valor
        .map((h) => h.habitacion)
        .filter(
          (h) =>
            h.id !== e.habitacionId &&
            tipo !== null &&
            tipoDe.get(h.id) === tipo &&
            !vigentes.some((b) => b.habitacionId === h.id && toca(b)) &&
            !abiertasVistas.some(
              (o) => o.habitacionId === h.id && toca({ desde: o.entrada, hasta: o.salida }),
            ),
        )
        .map((h) => ({ id: h.id, nombre: h.nombre }));
    };
    return {
      ok: true,
      dato: {
        reservas: abiertas.ok
          ? abiertas.valor.map(({ estadia: e }) => ({
              id: e.id,
              habitacionId: e.habitacionId,
              titular: e.titular,
              desde: e.entrada,
              hasta: e.salida,
              presente: presenteDe(e),
            }))
          : [],
        paraResolver: (paraResolver.ok ? paraResolver.valor : []).map((r) => {
          const e = abiertasVistas.find((x) => x.id === r.estadiaId);
          return {
            ...r,
            cambio: e === undefined ? null : { versionEsperada: e.version, libres: libresPara(e) },
          };
        }),
        hoy: hoy.valor,
        ayer: ayer.valor,
        ahora: instanteIsoEnArgentina(contexto.ahora).slice(0, 16),
        bloqueos: bloqueos.valor.map(aBloqueo),
        habitaciones: habitaciones.valor.map((h) => ({
          id: h.habitacion.id,
          nombre: h.habitacion.nombre,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Bloquea una habitación de la sucursal por noches; devuelve el id del bloqueo y si ya existía (la misma clave de creación otra vez). */
export function bloquearLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ bloqueoId: string; yaExistia: boolean }>>> {
  const porHoras =
    typeof crudo === "object" && crudo !== null && "horaHasta" in crudo && crudo.horaHasta !== "";
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCrearBloqueo,
    (p) =>
      siEsDeLaSucursal(
        [() => esHabitacionDeLaSucursal(d, contexto, sucursalId, p.habitacionId)],
        () =>
          d.casosDeUso().crearBloqueo(contexto, {
            id: p.claveDeCreacion,
            habitacionId: p.habitacionId,
            desde: p.desde,
            hasta: p.hasta,
            horaDesde: p.horaDesde,
            horaHasta: p.horaHasta,
            sinFin: p.sinFin,
            motivo: p.motivo,
            reservasAceptadas: p.reservasAceptadas,
          }),
      ),
    (s) => ({ bloqueoId: s.bloqueo.id, yaExistia: s.yaExistia }),
    porHoras ? traducirErrorAlBloquearPorHoras : traducirErrorDeReservas,
  );
}

/** Levanta un bloqueo de la sucursal desde hoy; repetirlo es éxito sin escribir (`yaEstaba`). */
export function levantarElBloqueo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ bloqueoId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeUnBloqueo,
    (p) =>
      siEsDeLaSucursal([() => esBloqueoDeLaSucursal(d, contexto, sucursalId, p.bloqueoId)], () =>
        d.casosDeUso().levantarBloqueo(contexto, p),
      ),
    (s) => ({ bloqueoId: s.bloqueo.id, yaEstaba: s.yaEstaba }),
  );
}

/**
 * Cambia de habitación una reserva desde «Para resolver»: mismas noches, otra habitación DEL MISMO TIPO (SUPUESTO DEC-RES-160: así no cambia el precio). Libre u ocupada lo decide el caso de
 * reprogramar, igual que siempre.
 */
export function cambiarDeHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ estadiaId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCambiarDeHabitacion,
    async (p) => {
      const ficha = await d.consultas().verEstadia(contexto, { estadiaId: p.estadiaId });
      if (!ficha.ok) return ficha;
      const e = ficha.valor.estadia;
      if (e.sucursalId !== sucursalId) return null;
      const habitaciones = await d
        .consultas()
        .listarHabitaciones(contexto, { sucursalId, incluirDadasDeBaja: false });
      if (!habitaciones.ok) return habitaciones;
      const tipoDe = (id: string) =>
        habitaciones.valor.find((h) => h.habitacion.id === id)?.tipo?.tipoId ?? null;
      const tipo = tipoDe(e.habitacionId);
      if (tipo === null || tipoDe(p.habitacionId) !== tipo) return null;
      return d.casosDeUso().reprogramarEstadia(contexto, {
        estadiaId: p.estadiaId,
        versionEsperada: p.versionEsperada,
        habitacionId: p.habitacionId,
        entrada: e.entrada,
        salida: e.salida,
      });
    },
    (s) => ({ estadiaId: s.estadia.id, yaEstaba: s.yaEstaba }),
    traducirErrorAlModificarLaEstadia,
  );
}
