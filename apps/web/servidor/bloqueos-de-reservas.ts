import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import {
  bloquearLaHabitacion,
  cambiarDeHabitacion,
  levantarElBloqueo,
  verLosBloqueos,
  type BloqueosParaLaPantalla,
} from "../../../src/composicion/bloqueos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_BLOQUEOS } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { campos, dependencias, enLaSucursal, sucursalDeTrabajo } from "./reservas";

/** El servidor de la pantalla «Bloqueos» de Reservas. La empresa, la persona y la sucursal las pone el servidor; del formulario solo se leen los campos de cada acción. */

/** Los bloqueos de la sucursal de trabajo (vigentes y levantados) y las habitaciones que se ofrecen para bloquear. */
export async function cargarLosBloqueos(
  contexto: ContextoOperativo,
): Promise<Respuesta<BloqueosParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  const lista = await verLosBloqueos(dependencias, contexto, sucursal.dato);
  return lista.ok
    ? lista
    : {
        ok: false,
        error: await errorConElPermisoQueFalta(contexto, lista.error, [
          "bloqueos.ver",
          "habitaciones.ver",
        ]),
      };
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
        ...campos(datos, [
          "habitacionId",
          "desde",
          "hasta",
          "horaDesde",
          "horaHasta",
          "motivo",
          "reservasAceptadas",
        ]),
        sinFin: datos.get("sinFin") === "on",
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
  return nombrandoElPermiso(
    ["estadias.reprogramar", "estadias.ver"],
    (contexto, sucursalId) =>
      cambiarDeHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        versionEsperada,
        ...campos(datos, ["habitacionId"]),
      }),
    [RUTA_DE_BLOQUEOS],
  );
}
