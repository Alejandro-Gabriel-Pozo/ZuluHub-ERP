import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ArmadoParaLaLista } from "../modulos/reservas/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import {
  leerElPedidoDeCrearArmado,
  leerElPedidoDeCrearCama,
  leerElPedidoDeEditarArmado,
  leerElPedidoDeEditarCama,
  leerElPedidoDeLosArmadosDeLaHabitacion,
  leerElPedidoDeUnaCama,
  leerElPedidoDeUnArmado,
} from "./entradas-de-reservas";
import {
  accionDeReservas,
  accionDeReservasDeLaEmpresa,
  respuestaGenericaDeReservas,
} from "./errores-de-reservas";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esHabitacionDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * Las pantallas «Armados» y «Camas» de Reservas y el botón «Armados» de cada habitación (maqueta v3 del dueño, 12/12/2026; DEC-RES-040): el catálogo de armados y de camas de la EMPRESA (no son
 * de una sucursal), qué camas ofrece cada armado y qué armados admite cada habitación de la sucursal de trabajo. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next
 * (igual que `bloqueos-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/armados-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta** (`armados.*`, `camas.*`, `habitaciones.editar`). Acá no se decide ningún permiso: con el módulo en desarrollo, sin el permiso o sin el
 *    módulo sale el motivo del guard, sin dato alguno.
 *  - **La empresa y la persona las pone el servidor**; el catálogo no tiene sucursal. Lo que sí es de una sucursal (los armados de una habitación) la recibe ya resuelta: vacía cierra con el
 *    genérico y una habitación de otra sucursal o de otra empresa es indistinguible de una que no existe.
 *  - **Repetir no duplica.** Crear lleva la clave de creación que fijó la página (el id del armado o de la cama): la misma otra vez devuelve lo ya creado, también cuando además se definen sus
 *    camas; editar, activar, desactivar y definir devuelven `yaEstaba` sin escribir ni auditar.
 *  - **Nada de más sale.** Lista blanca campo por campo. Todo resultado sale por el camino común (`aRespuesta`, ADR-016, con `traducirErrorDeReservas`: lo propio del módulo, el genérico).
 */

export type CamaParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  descripcion: string;
  activa: boolean;
  version: number;
}>;

export type ArmadoParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  plazas: number;
  activo: boolean;
  version: number;
  /** Las camas que ofrece hoy (activas en el armado). */
  camas: readonly Readonly<{ id: string; nombre: string; descripcion: string }>[];
  /** En cuántas habitaciones se admite hoy. */
  habitaciones: number;
}>;

/** `camas`: el catálogo completo (activas y no), para ofrecer al elegir las que ofrece un armado. */
export type ArmadosParaLaPantalla = Readonly<{
  armados: readonly ArmadoParaLaPantalla[];
  camas: readonly CamaParaLaPantalla[];
}>;

export type CamasParaLaPantalla = Readonly<{ camas: readonly CamaParaLaPantalla[] }>;

/** Lo que la pantalla «Habitaciones» necesita para su botón «Armados»: los armados del catálogo y cuáles admite cada habitación de la sucursal. */
export type ArmadosDeLasHabitacionesParaLaPantalla = Readonly<{
  armados: readonly Readonly<{ id: string; nombre: string; plazas: number; activo: boolean }>[];
  admitidos: readonly Readonly<{ habitacionId: string; armadoId: string }>[];
}>;

const aCama = (c: CamaParaLaPantalla): CamaParaLaPantalla => ({
  id: c.id,
  nombre: c.nombre,
  descripcion: c.descripcion,
  activa: c.activa,
  version: c.version,
});

const aArmado = (f: ArmadoParaLaLista, habitaciones: number): ArmadoParaLaPantalla => ({
  id: f.armado.id,
  nombre: f.armado.nombre,
  plazas: f.armado.plazas,
  activo: f.armado.activo,
  version: f.armado.version,
  camas: f.camas.map((c) => ({ id: c.id, nombre: c.nombre, descripcion: c.descripcion })),
  habitaciones,
});

/** Los armados (activos y desactivados), el catálogo de camas y en cuántas habitaciones se admite cada armado. Es una LECTURA: no escribe ni audita. */
export async function verLosArmados(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<ArmadosParaLaPantalla>> {
  try {
    const armados = await d.consultas().listarArmados(contexto, { incluirInactivos: true });
    if (!armados.ok) return conError(armados.error, d);
    const camas = await d.consultas().listarCamas(contexto, { incluirInactivos: true });
    if (!camas.ok) return conError(camas.error, d);
    const admitidos = await d.consultas().armadosDeLasHabitaciones(contexto, {});
    if (!admitidos.ok) return conError(admitidos.error, d);
    const cuantas = (armadoId: string): number =>
      new Set(
        admitidos.valor
          .filter((a) => a.activa && a.armadoId === armadoId)
          .map((a) => a.habitacionId),
      ).size;
    return {
      ok: true,
      dato: {
        armados: armados.valor.map((f) => aArmado(f, cuantas(f.armado.id))),
        camas: camas.valor.map(aCama),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Las camas del catálogo (activas y desactivadas). Es una LECTURA. */
export async function verLasCamas(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<CamasParaLaPantalla>> {
  try {
    const camas = await d.consultas().listarCamas(contexto, { incluirInactivos: true });
    if (!camas.ok) return conError(camas.error, d);
    return { ok: true, dato: { camas: camas.valor.map(aCama) } };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Los armados del catálogo y los que admite cada habitación de la sucursal. Es una LECTURA. Sin sucursal, el genérico. */
export async function verLosArmadosDeLasHabitaciones(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<ArmadosDeLasHabitacionesParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const armados = await d.consultas().listarArmados(contexto, { incluirInactivos: true });
    if (!armados.ok) return conError(armados.error, d);
    const admitidos = await d.consultas().armadosDeLasHabitaciones(contexto, { sucursalId });
    if (!admitidos.ok) return conError(admitidos.error, d);
    return {
      ok: true,
      dato: {
        armados: armados.valor.map((f) => ({
          id: f.armado.id,
          nombre: f.armado.nombre,
          plazas: f.armado.plazas,
          activo: f.armado.activo,
        })),
        admitidos: admitidos.valor
          .filter((a) => a.activa)
          .map((a) => ({ habitacionId: a.habitacionId, armadoId: a.armadoId })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Crea un armado y, si se pidieron, define las camas que ofrece (con el mismo id): devuelve el id y si ya existía (la misma clave de creación otra vez). Si definir las camas se rechaza, el armado
 * ya quedó creado y repetir el pedido con la misma clave lo retoma sin duplicar.
 */
export function crearElArmado(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ armadoId: string; yaExistia: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeCrearArmado,
    async (p): Promise<Resultado<Readonly<{ armadoId: string; yaExistia: boolean }>, unknown>> => {
      const creado = await d
        .casosDeUso()
        .crearArmado(contexto, { id: p.claveDeCreacion, nombre: p.nombre, plazas: p.plazas });
      if (!creado.ok) return creado;
      if (p.camaIds.length > 0) {
        const camas = await d.casosDeUso().definirCamasDelArmado(contexto, {
          armadoId: creado.valor.armado.id,
          camaIds: p.camaIds,
        });
        if (!camas.ok) return camas;
      }
      return ok({ armadoId: creado.valor.armado.id, yaExistia: creado.valor.yaExistia });
    },
    (s) => s,
  );
}

/** Cambia el nombre de un armado, con la versión que la persona vio, y deja las camas que ofrece como las eligió. */
export function editarElArmado(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ armadoId: string; yaEstaba: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeEditarArmado,
    async (p): Promise<Resultado<Readonly<{ armadoId: string; yaEstaba: boolean }>, unknown>> => {
      const editado = await d.casosDeUso().editarArmado(contexto, {
        armadoId: p.armadoId,
        versionEsperada: p.versionEsperada,
        nombre: p.nombre,
      });
      if (!editado.ok) return editado;
      const camas = await d
        .casosDeUso()
        .definirCamasDelArmado(contexto, { armadoId: p.armadoId, camaIds: p.camaIds });
      if (!camas.ok) return camas;
      return ok({ armadoId: p.armadoId, yaEstaba: editado.valor.yaEstaba && camas.valor.yaEstaba });
    },
    (s) => s,
  );
}

/** Desactiva (`activo: false`) o reactiva (`activo: true`) el armado; repetirlo es éxito sin escribir (`yaEstaba`). */
export function cambiarElEstadoDelArmado(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  activo: boolean,
): Promise<Respuesta<Readonly<{ armadoId: string; yaEstaba: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeUnArmado,
    (p) =>
      activo
        ? d.casosDeUso().reactivarArmado(contexto, p)
        : d.casosDeUso().desactivarArmado(contexto, p),
    (s) => ({ armadoId: s.armado.id, yaEstaba: s.yaEstaba }),
  );
}

/** Crea una cama del catálogo; devuelve su id y si ya existía (la misma clave de creación otra vez). */
export function crearLaCama(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ camaId: string; yaExistia: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeCrearCama,
    (p) =>
      d.casosDeUso().crearCama(contexto, {
        id: p.claveDeCreacion,
        nombre: p.nombre,
        descripcion: p.descripcion,
      }),
    (s) => ({ camaId: s.cama.id, yaExistia: s.yaExistia }),
  );
}

/** Cambia el nombre y la descripción de una cama, con la versión que la persona vio. */
export function editarLaCama(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ camaId: string; yaEstaba: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeEditarCama,
    (p) => d.casosDeUso().editarCama(contexto, p),
    (s) => ({ camaId: s.cama.id, yaEstaba: s.yaEstaba }),
  );
}

/** Desactiva (`activa: false`) o reactiva (`activa: true`) la cama; repetirlo es éxito sin escribir (`yaEstaba`). */
export function cambiarElEstadoDeLaCama(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  activa: boolean,
): Promise<Respuesta<Readonly<{ camaId: string; yaEstaba: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeUnaCama,
    (p) =>
      activa
        ? d.casosDeUso().reactivarCama(contexto, p)
        : d.casosDeUso().desactivarCama(contexto, p),
    (s) => ({ camaId: s.cama.id, yaEstaba: s.yaEstaba }),
  );
}

/** Define los armados que admite una habitación de la sucursal (el conjunto final); una habitación de otra sucursal es indistinguible de una que no existe. */
export function definirLosArmadosDeLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeLosArmadosDeLaHabitacion,
    (p) =>
      siEsDeLaSucursal(
        [() => esHabitacionDeLaSucursal(d, contexto, sucursalId, p.habitacionId)],
        () => d.casosDeUso().definirArmadosDeLaHabitacion(contexto, p),
      ),
    (s) => ({ yaEstaba: s.yaEstaba }),
  );
}
