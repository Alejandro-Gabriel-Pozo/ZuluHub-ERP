import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  Capacidad,
  CasosDeUsoDeReservas,
  ConsultasDeReservas,
  BloqueoParaLaLista,
  HabitacionParaLaLista,
  TipoParaLaLista,
} from "../modulos/reservas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { respuestaGenericaDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";

/**
 * Las dos LISTAS de las pantallas «Tipos de habitación» y «Habitaciones» de Reservas (PR-RES-1) y lo que la pantalla recibe de cada fila (lista blanca, campo por campo). Es la parte de
 * lectura de `reservas-web.ts` (que la reexporta y que usa las lecturas de la sucursal para comprobar que lo pedido sea de ella); se separó por el largo del archivo. Las reglas y su
 * chequeo, en el encabezado de `reservas-web.ts`.
 */

export type DependenciasDeReservasWeb = Readonly<{
  casosDeUso: () => Pick<
    CasosDeUsoDeReservas,
    | "crearTipoDeHabitacion"
    | "editarTipoDeHabitacion"
    | "cambiarCapacidadDelTipo"
    | "desactivarTipoDeHabitacion"
    | "reactivarTipoDeHabitacion"
    | "crearTipoDeEmpresa"
    | "editarTipoDeEmpresa"
    | "darDeBajaTipoDeEmpresa"
    | "crearHabitacion"
    | "editarHabitacion"
    | "moverHabitacionDeTipo"
    | "darDeBajaHabitacion"
    | "reactivarHabitacion"
    | "crearBloqueo"
    | "levantarBloqueo"
    | "crearArmado"
    | "editarArmado"
    | "desactivarArmado"
    | "reactivarArmado"
    | "crearCama"
    | "editarCama"
    | "desactivarCama"
    | "reactivarCama"
    | "definirCamasDelArmado"
    | "definirArmadosDeLaHabitacion"
    | "crearReserva"
    | "registrarEntrada"
    | "registrarSalida"
    | "noPermitirConsumos"
    | "volverAPermitirConsumos"
    | "cancelarEstadia"
    | "marcarNoShow"
    | "vincularReservaConCliente"
    | "editarEstadia"
    | "reprogramarEstadia"
    | "deshacerCambioDeEstadia"
    | "cambiarArmadoDeLaEstadia"
    | "vincularEstadiaConCliente"
    | "ajustarPrecio"
    | "pasarNochesALaCuenta"
    | "quitarRenglones"
    | "copiarPrecioPactado"
    | "pactarPrecio"
  >;
  consultas: () => Pick<
    ConsultasDeReservas,
    | "cuentaDeLaEstadia"
    | "avisoDeSalida"
    | "cobroDeLaClave"
    | "fichasParecidasParaCobrar"
    | "tiposParaElGrupo"
    | "listarTiposDeHabitacion"
    | "listarTiposDeEmpresa"
    | "listarHabitaciones"
    | "listarBloqueos"
    | "listarArmados"
    | "listarCamas"
    | "armadosDeLasHabitaciones"
    | "disponibilidad"
    | "listarEstadias"
    | "listarParaResolver"
    | "huespedYaSeAlojo"
    | "verEstadia"
    | "verReserva"
    | "reservaDeUnaFactura"
    | "precioDeLaEstadia"
    | "opcionesDePrecio"
    | "repartoDelPrecioAMano"
    | "cortesiasPorUsuarioYDia"
    | "estadiasSinPrecio"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type CapacidadParaLaPantalla = Readonly<{
  maximoAdultos: number;
  maximoMenores: number;
  plazas: number;
  plazasEnCamaCompartida: number;
  maximoCamasExtra: number;
  maximoCunas: number;
}>;

export type TipoParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  encuadre: "HOSPEDAJE" | "LOCACION";
  activo: boolean;
  version: number;
  /** La que rige hoy. */
  capacidad: CapacidadParaLaPantalla | null;
  /** Un cambio de capacidad cargado para más adelante. */
  proximaCapacidad: Readonly<{ vigenteDesde: string; capacidad: CapacidadParaLaPantalla }> | null;
  /** Cuántas habitaciones sin baja tienen este tipo hoy. */
  habitaciones: number;
  /** A qué tipo de la empresa corresponde; `null` sin asignar. */
  tipoDeEmpresaId: string | null;
}>;

export type TipoDeEmpresaParaLaPantalla = Readonly<{ id: string; nombre: string; version: number }>;

/** `hoy`: el día de negocio de Argentina (`aaaa-mm-dd`), para que la pantalla ofrezca las fechas desde hoy o mañana. */
export type TiposParaLaPantalla = Readonly<{
  hoy: string;
  tipos: readonly TipoParaLaPantalla[];
  /** Los tipos activos de la empresa. */
  tiposDeEmpresa: readonly TipoDeEmpresaParaLaPantalla[];
}>;

export type HabitacionParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  /** `HH:MM`. */
  horaEntrada: string;
  horaSalida: string;
  version: number;
  /** Hoy ya no se ofrece. */
  dadaDeBaja: boolean;
  /** El día de una baja cargada para más adelante (`aaaa-mm-dd`). */
  bajaProgramada: string | null;
  /** El tipo que rige hoy. */
  tipo: Readonly<{ id: string; nombre: string }> | null;
  /** Un cambio de tipo cargado para más adelante. */
  proximoTipo: Readonly<{ id: string; nombre: string; vigenteDesde: string }> | null;
}>;

export type HabitacionesParaLaPantalla = Readonly<{
  hoy: string;
  habitaciones: readonly HabitacionParaLaPantalla[];
  /** Los tipos de la sucursal (para elegir al crear o cambiar de tipo: la pantalla ofrece los activos). */
  tipos: readonly Readonly<{ id: string; nombre: string; activo: boolean }>[];
}>;

/** Una lectura rechazada: deja el motivo interno en el registro y sale traducida (el mismo camino que las acciones). */
export const conError = (
  error: unknown,
  d: Pick<DependenciasDeReservasWeb, "respuesta">,
): Respuesta<never> =>
  aRespuesta(
    errDelRechazo(d.respuesta, "reservas", error, traducirErrorDeReservas),
    d.respuesta,
    (nunca: never) => nunca,
  );

const aCapacidad = (c: Capacidad): CapacidadParaLaPantalla => ({
  maximoAdultos: c.maximoAdultos,
  maximoMenores: c.maximoMenores,
  plazas: c.plazas,
  plazasEnCamaCompartida: c.plazasEnCamaCompartida,
  maximoCamasExtra: c.maximoCamasExtra,
  maximoCunas: c.maximoCunas,
});

const aTipo = (t: TipoParaLaLista): TipoParaLaPantalla => ({
  id: t.tipo.id,
  nombre: t.tipo.nombre,
  encuadre: t.tipo.encuadre,
  activo: t.tipo.activa,
  version: t.tipo.version,
  capacidad: t.capacidad === null ? null : aCapacidad(t.capacidad.capacidad),
  proximaCapacidad:
    t.proximaCapacidad === null
      ? null
      : {
          vigenteDesde: t.proximaCapacidad.vigenteDesde,
          capacidad: aCapacidad(t.proximaCapacidad.capacidad),
        },
  habitaciones: t.habitaciones,
  tipoDeEmpresaId: t.tipo.tipoDeEmpresaId,
});

const aHabitacion = (
  h: HabitacionParaLaLista,
  hoy: string,
  nombres: ReadonlyMap<string, string>,
): HabitacionParaLaPantalla => {
  const baja = h.habitacion.inactivoDesde;
  return {
    id: h.habitacion.id,
    nombre: h.habitacion.nombre,
    horaEntrada: h.habitacion.horaEntrada,
    horaSalida: h.habitacion.horaSalida,
    version: h.habitacion.version,
    dadaDeBaja: baja !== null && baja <= hoy,
    bajaProgramada: baja !== null && baja > hoy ? baja : null,
    tipo: h.tipo === null ? null : { id: h.tipo.tipoId, nombre: nombres.get(h.tipo.tipoId) ?? "" },
    proximoTipo:
      h.proximoTipo === null
        ? null
        : {
            id: h.proximoTipo.tipoId,
            nombre: nombres.get(h.proximoTipo.tipoId) ?? "",
            vigenteDesde: h.proximoTipo.vigenteDesde,
          },
  };
};

/** El día de negocio del pedido (el `ahora` del contexto, igual que el caso de uso). */
export function hoyDe(contexto: ContextoOperativo): Resultado<string, "FECHA_INVALIDA"> {
  const hoy = hoyEnArgentina(contexto.ahora);
  return hoy.ok ? ok(String(hoy.valor)) : err("FECHA_INVALIDA");
}

export async function tiposDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<readonly TipoParaLaLista[], unknown>> {
  return d.consultas().listarTiposDeHabitacion(contexto, { sucursalId, incluirInactivos: true });
}

export async function habitacionesDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<readonly HabitacionParaLaLista[], unknown>> {
  return d.consultas().listarHabitaciones(contexto, { sucursalId, incluirDadasDeBaja: true });
}

/** Los bloqueos de la sucursal: los vigentes y los levantados (la pantalla muestra u oculta estos últimos). */
export async function bloqueosDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<readonly BloqueoParaLaLista[], unknown>> {
  return d
    .consultas()
    .listarBloqueos(contexto, { sucursalId, incluirLevantados: true, incluirTerminados: true });
}

/** Todos los tipos de la sucursal (activos y desactivados), por nombre. Es una LECTURA: no escribe ni audita. Sin sucursal, el genérico. */
export async function verLosTiposDeHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<TiposParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoy = hoyDe(contexto);
  if (!hoy.ok) return conError(hoy.error, d);
  try {
    const lista = await tiposDeLaSucursal(d, contexto, sucursalId);
    if (!lista.ok) return conError(lista.error, d);
    const deEmpresa = await d.consultas().listarTiposDeEmpresa(contexto);
    if (!deEmpresa.ok) return conError(deEmpresa.error, d);
    return {
      ok: true,
      dato: {
        hoy: hoy.valor,
        tipos: lista.valor.map(aTipo),
        tiposDeEmpresa: deEmpresa.valor.map(({ id, nombre, version }) => ({ id, nombre, version })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Todas las habitaciones de la sucursal (también las dadas de baja), por nombre, con los tipos de la sucursal. Es una LECTURA. Sin sucursal, el genérico. */
export async function verLasHabitaciones(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<HabitacionesParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoy = hoyDe(contexto);
  if (!hoy.ok) return conError(hoy.error, d);
  try {
    const habitaciones = await habitacionesDeLaSucursal(d, contexto, sucursalId);
    if (!habitaciones.ok) return conError(habitaciones.error, d);
    const tipos = await tiposDeLaSucursal(d, contexto, sucursalId);
    if (!tipos.ok) return conError(tipos.error, d);
    const nombres = new Map(tipos.valor.map((t) => [t.tipo.id, t.tipo.nombre]));
    return {
      ok: true,
      dato: {
        hoy: hoy.valor,
        habitaciones: habitaciones.valor.map((h) => aHabitacion(h, hoy.valor, nombres)),
        tipos: tipos.valor.map((t) => ({
          id: t.tipo.id,
          nombre: t.tipo.nombre,
          activo: t.tipo.activa,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
