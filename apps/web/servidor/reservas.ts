import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  definirLosArmadosDeLaHabitacion,
  verLosArmadosDeLasHabitaciones,
  type ArmadosDeLasHabitacionesParaLaPantalla,
} from "../../../src/composicion/armados-web";
import {
  bloquearLaHabitacion,
  cambiarDeHabitacion,
  levantarElBloqueo,
  verLosBloqueos,
  type BloqueosParaLaPantalla,
} from "../../../src/composicion/bloqueos-web";
import {
  crearLaReserva,
  verLaCargaDeReserva,
  type CargaDeReservaParaLaPantalla,
} from "../../../src/composicion/cargar-reserva-web";
import { huespedYaSeAlojo } from "../../../src/composicion/huesped-recurrente-web";
import {
  verElCalendario,
  type CalendarioParaLaPantalla,
} from "../../../src/composicion/calendario-web";
import type { PedidoDelCalendario } from "../../../src/composicion/rango-del-calendario";
import {
  cambiarElEstadoDelTipo as cambiarElEstadoDelTipoWeb,
  cambiarLaCapacidad,
  crearElTipo,
  crearLaHabitacion,
  darDeBajaLaHabitacion,
  editarElTipo,
  editarLaHabitacion,
  moverLaHabitacionDeTipo,
  reactivarLaHabitacion,
  verLasHabitaciones,
  verLosTiposDeHabitacion,
  type DependenciasDeReservasWeb,
  type HabitacionesParaLaPantalla,
  type TiposParaLaPantalla,
} from "../../../src/composicion/reservas-web";
import {
  RUTA_DE_ARMADOS,
  RUTA_DE_BLOQUEOS,
  RUTA_DE_CALENDARIO,
  RUTA_DE_HABITACIONES,
  RUTA_DE_TIPOS_DE_HABITACION,
} from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { pedidoDeLaReserva } from "./pedido-de-reserva";
import { textoDe, textosDe } from "./formularios-de-caja";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * El servidor de las pantallas «Tipos de habitación» y «Habitaciones» de Reservas (PR-RES-1). La empresa y la persona las pone `conLaEmpresa`; la sucursal, `sucursalDelPedido` (la
 * efectiva del dispositivo, `""` si ninguna: la composición cierra con el genérico, nunca «todas»). Del formulario solo se leen los campos de cada acción, por nombre: la sucursal, la
 * empresa o la versión que mande el navegador no se miran (la versión y la clave de creación las liga la página con `.bind`). Con éxito, la lista se vuelve a pedir (`revalidatePath`) y
 * el formulario queda sin error: la pantalla cierra su panel y muestra lo nuevo. Chequeo: `test/web/servidor-reservas.test.ts` (la regla) y `test/integracion/reservas-web.test.ts` (con la base real).
 */

export const dependencias: DependenciasDeReservasWeb = {
  casosDeUso: web.casosDeUsoDeReservas,
  consultas: web.consultasDeReservas,
  respuesta: dependenciasDeSesion.respuesta,
};

/** La clave de creación de UN intento (alta de tipo o de habitación, cambio de capacidad o de tipo): la fija la página al abrirse. Previene: que un doble toque o un reintento por red cortada creen dos. */
export const nuevaClaveDeReservas = (): string => crypto.randomUUID();

/** La sucursal con la que se trabaja: la que el servidor resuelve, `""` si ninguna (nunca «todas»). */
export async function sucursalDeTrabajo(contexto: ContextoOperativo): Promise<Respuesta<string>> {
  const sucursal = await sucursalDelPedido(contexto);
  return sucursal.ok ? { ok: true, dato: sucursal.dato.efectiva } : sucursal;
}

/** Los tipos de habitación de la sucursal de trabajo (activos y desactivados), con el contexto que ya resolvió la página. */
export async function cargarLosTiposDeHabitacion(
  contexto: ContextoOperativo,
): Promise<Respuesta<TiposParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLosTiposDeHabitacion(dependencias, contexto, sucursal.dato) : sucursal;
}

/** Las habitaciones de la sucursal de trabajo (también las dadas de baja), con los tipos para elegir. */
export async function cargarLasHabitaciones(
  contexto: ContextoOperativo,
): Promise<Respuesta<HabitacionesParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLasHabitaciones(dependencias, contexto, sucursal.dato) : sucursal;
}

/** Los bloqueos de la sucursal de trabajo (vigentes y levantados) y las habitaciones que se ofrecen para bloquear. */
export async function cargarLosBloqueos(
  contexto: ContextoOperativo,
): Promise<Respuesta<BloqueosParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLosBloqueos(dependencias, contexto, sucursal.dato) : sucursal;
}

/** El calendario de la sucursal de trabajo para el rango del pedido (la semana o el mes; sin pedido, el de hoy). Del pedido solo se toman la vista y el día: el rango lo fija la composición. */
export async function cargarElCalendario(
  contexto: ContextoOperativo,
  pedido: PedidoDelCalendario,
): Promise<Respuesta<CalendarioParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verElCalendario(dependencias, contexto, sucursal.dato, pedido) : sucursal;
}

/** Los armados del catálogo y los que admite cada habitación de la sucursal de trabajo (para el botón «Armados» de «Habitaciones»). */
export async function cargarLosArmadosDeLasHabitaciones(
  contexto: ContextoOperativo,
): Promise<Respuesta<ArmadosDeLasHabitacionesParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok
    ? verLosArmadosDeLasHabitaciones(dependencias, contexto, sucursal.dato)
    : sucursal;
}

/** Lo que «Cargar reserva» ofrece en la sucursal de trabajo: las habitaciones con los armados que admiten y las camas de cada armado. */
export async function cargarLaCargaDeReserva(
  contexto: ContextoOperativo,
): Promise<Respuesta<CargaDeReservaParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLaCargaDeReserva(dependencias, contexto, sucursal.dato) : sucursal;
}

const CAMPOS_DE_LA_CAPACIDAD = [
  "maximoAdultos",
  "maximoMenores",
  "plazas",
  "plazasEnCamaCompartida",
  "maximoCamasExtra",
  "maximoCunas",
] as const;

/** Solo los campos nombrados, como texto (lo que falta queda vacío y lo rechaza la composición). */
const campos = (datos: FormData | undefined, nombres: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    nombres.map((nombre) => [nombre, datos === undefined ? "" : textoDe(datos, nombre)]),
  );

/**
 * Corre la acción en la sucursal de trabajo; con éxito vuelve a pedir LAS DOS pantallas (la de tipos cuenta las habitaciones de cada tipo y la de habitaciones muestra los tipos) y deja el
 * formulario sin error.
 */
export async function enLaSucursal(
  hacer: (contexto: ContextoOperativo, sucursalId: string) => Promise<Respuesta<unknown>>,
  rutas: readonly string[] = [RUTA_DE_TIPOS_DE_HABITACION, RUTA_DE_HABITACIONES],
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    return sucursal.ok ? hacer(contexto, sucursal.dato) : sucursal;
  });
  if (!respuesta.ok) return { error: respuesta.error };
  for (const ruta of rutas) revalidatePath(ruta);
  return { error: null };
}

/** Como `enLaSucursal`, pero un rechazo por permiso dice cuál de esos falta. */
function nombrandoElPermiso(
  acciones: readonly ClaveAccion[],
  hacer: (contexto: ContextoOperativo, sucursalId: string) => Promise<Respuesta<unknown>>,
  rutas: readonly string[],
): Promise<ResultadoDeAccion> {
  return enLaSucursal(async (contexto, sucursalId) => {
    const r = await hacer(contexto, sucursalId);
    return r.ok
      ? r
      : { ok: false, error: await errorConElPermisoQueFalta(contexto, r.error, acciones) };
  }, rutas);
}

export function darDeAltaElTipo(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    crearElTipo(dependencias, contexto, sucursalId, {
      claveDeCreacion,
      ...campos(datos, ["nombre", "encuadre", ...CAMPOS_DE_LA_CAPACIDAD]),
    }),
  );
}

export function guardarElTipo(
  tipoId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    editarElTipo(dependencias, contexto, sucursalId, {
      tipoId,
      versionEsperada,
      ...campos(datos, ["nombre", "encuadre"]),
      // Solo si la ventana mostró el selector: sin él, la asignación no se toca.
      ...(datos.has("tipoDeEmpresaId") ? campos(datos, ["tipoDeEmpresaId"]) : {}),
    }),
  );
}

export function cambiarLaCapacidadDelTipo(
  claveDeCreacion: string,
  tipoId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    cambiarLaCapacidad(dependencias, contexto, sucursalId, {
      claveDeCreacion,
      tipoId,
      ...campos(datos, ["vigenteDesde", ...CAMPOS_DE_LA_CAPACIDAD]),
    }),
  );
}

/** Desactiva (`activo: false`) o reactiva (`activo: true`) el tipo. */
export function cambiarElEstadoDelTipo(
  tipoId: string,
  versionEsperada: number,
  activo: boolean,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    cambiarElEstadoDelTipoWeb(
      dependencias,
      contexto,
      sucursalId,
      { tipoId, versionEsperada },
      activo,
    ),
  );
}

export function darDeAltaLaHabitacion(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    crearLaHabitacion(dependencias, contexto, sucursalId, {
      claveDeCreacion,
      ...campos(datos, ["nombre", "tipoId", "horaEntrada", "horaSalida"]),
    }),
  );
}

export function guardarLaHabitacion(
  habitacionId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    editarLaHabitacion(dependencias, contexto, sucursalId, {
      habitacionId,
      versionEsperada,
      ...campos(datos, ["nombre", "horaEntrada", "horaSalida"]),
    }),
  );
}

export function cambiarElTipoDeLaHabitacion(
  claveDeCreacion: string,
  habitacionId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    moverLaHabitacionDeTipo(dependencias, contexto, sucursalId, {
      claveDeCreacion,
      habitacionId,
      ...campos(datos, ["tipoId", "vigenteDesde"]),
    }),
  );
}

export function darDeBajaLaHabitacionDeReservas(
  habitacionId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    darDeBajaLaHabitacion(dependencias, contexto, sucursalId, {
      habitacionId,
      versionEsperada,
      ...campos(datos, ["desde"]),
    }),
  );
}

export function reactivarLaHabitacionDeReservas(
  habitacionId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    reactivarLaHabitacion(dependencias, contexto, sucursalId, { habitacionId, versionEsperada }),
  );
}

/** Bloquea una habitación de la sucursal por noches; la clave de creación la fija la página. */
export function bloquearLaHabitacionDeReservas(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return nombrandoElPermiso(
    ["bloqueos.crear", "estadias.ver"],
    (contexto, sucursalId) =>
      bloquearLaHabitacion(dependencias, contexto, sucursalId, {
        claveDeCreacion,
        ...campos(datos, ["habitacionId", "desde", "hasta", "motivo", "reservasAceptadas"]),
      }),
    [RUTA_DE_BLOQUEOS],
  );
}

/** Levanta el bloqueo desde hoy; repetirlo es éxito sin escribir. */
export function levantarElBloqueoDeReservas(bloqueoId: string): Promise<ResultadoDeAccion> {
  return nombrandoElPermiso(
    ["bloqueos.levantar"],
    (contexto, sucursalId) => levantarElBloqueo(dependencias, contexto, sucursalId, { bloqueoId }),
    [RUTA_DE_BLOQUEOS],
  );
}

/** Cambia de habitación una reserva que quedó bajo un bloqueo; la estadía y la versión las ligó la página. */
export function cambiarDeHabitacionDeReservas(
  estadiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      cambiarDeHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        versionEsperada,
        ...campos(datos, ["habitacionId"]),
      }),
    [RUTA_DE_BLOQUEOS],
  );
}

/** Define los armados que admite la habitación (el conjunto final que mandó la ventana); con éxito vuelve a pedir «Habitaciones» y «Armados» (cuenta las habitaciones de cada armado). */
export function definirLosArmadosDeLaHabitacionDeReservas(
  habitacionId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      definirLosArmadosDeLaHabitacion(dependencias, contexto, sucursalId, {
        habitacionId,
        armadoIds: textosDe(datos, "armadoIds"),
      }),
    [RUTA_DE_HABITACIONES, RUTA_DE_ARMADOS],
  );
}

/**
 * Crea la reserva con las habitaciones del formulario. El id de la reserva y el de cada estadía los fija la página (ligados con `.bind`): un doble clic o un reintento son UNA reserva. Con éxito
 * vuelve a pedir el Calendario (`revalidatePath`) y la pantalla navega a él: la acción no redirige.
 */
export function crearLaReservaDeReservas(
  reservaId: string,
  estadiaIds: readonly string[],
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      crearLaReserva(
        dependencias,
        contexto,
        sucursalId,
        pedidoDeLaReserva(reservaId, estadiaIds, datos),
      ),
    [RUTA_DE_CALENDARIO],
  );
}

/**
 * El aviso «Este huésped ya se alojó antes» de «Cargar reserva» (DEC-RES-045): un sí o un no, en la sucursal de trabajo y para la empresa de la persona (la pone `conLaEmpresa`). Solo lee: sin
 * `revalidatePath`. Es una ayuda: cualquier fallo (sin sesión, sin permiso, sin sucursal, error) sale como «no», sin detalle.
 */
export async function avisarSiElHuespedYaSeAlojo(datos: {
  documentoTipo: string;
  documentoNumero: string;
  telefono: string;
  email: string;
}): Promise<boolean> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    return sucursal.ok
      ? huespedYaSeAlojo(dependencias, contexto, sucursal.dato, {
          ...(datos.documentoTipo === "" ? {} : { documentoTipo: datos.documentoTipo }),
          ...(datos.documentoNumero === "" ? {} : { documentoNumero: datos.documentoNumero }),
          ...(datos.telefono === "" ? {} : { telefono: datos.telefono }),
          ...(datos.email === "" ? {} : { email: datos.email }),
        })
      : sucursal;
  });
  return respuesta.ok && respuesta.dato.yaSeAlojo;
}
