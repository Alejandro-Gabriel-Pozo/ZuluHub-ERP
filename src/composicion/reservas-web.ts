import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  leerElPedidoDeCambiarCapacidad,
  leerElPedidoDeCrearHabitacion,
  leerElPedidoDeCrearTipo,
  leerElPedidoDeCrearTipoDeEmpresa,
  leerElPedidoDeEditarTipoDeEmpresa,
  leerElPedidoDeUnTipoDeEmpresa,
  leerElPedidoDeDarDeBaja,
  leerElPedidoDeEditarHabitacion,
  leerElPedidoDeEditarTipo,
  leerElPedidoDeMoverHabitacion,
  leerElPedidoDeUnaHabitacion,
  leerElPedidoDeUnTipo,
} from "./entradas-de-reservas";
import {
  accionDeReservas,
  accionDeReservasDeLaEmpresa,
  traducirErrorDeTipoDeEmpresa,
} from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import {
  esHabitacionDeLaSucursal,
  esTipoDeLaSucursal,
  siEsDeLaSucursal,
} from "./reservas-web-pertenencia";

export {
  verLasHabitaciones,
  verLosTiposDeHabitacion,
  type CapacidadParaLaPantalla,
  type DependenciasDeReservasWeb,
  type HabitacionesParaLaPantalla,
  type HabitacionParaLaPantalla,
  type TipoDeEmpresaParaLaPantalla,
  type TipoParaLaPantalla,
  type TiposParaLaPantalla,
} from "./reservas-web-listas";

/**
 * Las pantallas «Tipos de habitación» y «Habitaciones» de Reservas (PR-RES-1; maqueta aprobada el 11/12/2026, DEC-RES-030): las dos listas de la sucursal de trabajo y las acciones de
 * crear, editar, cambiar la capacidad, desactivar y reactivar un tipo, y crear, editar, cambiar de tipo, dar de baja y reactivar una habitación. Vive acá, y no en `apps/web`, para probarse
 * con la base real sin levantar Next (igual que `mesas-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/reservas-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta** (`tipos_de_habitacion.*`, `habitaciones.*`). Acá no se decide ningún permiso. Con `reservas` en desarrollo (hoy), sin el permiso o
 *    sin el módulo sale el motivo del guard, sin dato alguno.
 *  - **La sucursal la pone el servidor** (`sucursalId` llega ya resuelta por `apps/web/servidor/reservas.ts`, nunca del pedido): vacía (sin sucursal elegida) cierra con el genérico, nunca
 *    se asume «todas». Las listas son de ESA sucursal (la consulta la exige en el alcance). Un tipo o una habitación que no es de esa sucursal es indistinguible de uno que no existe: el
 *    genérico; también el tipo al que se asigna o se pasa una habitación.
 *  - **Repetir no duplica.** Crear un tipo o una habitación, cambiar la capacidad y cambiar de tipo llevan la clave de creación que fijó la página: la misma otra vez devuelve lo ya creado,
 *    sin escribir ni auditar. Editar con lo ya aplicado no escribe; desactivar y reactivar devuelven `yaEstaba`.
 *  - **Dos cambios a la vez no se pisan.** Editar, desactivar, reactivar y dar de baja llevan la versión que la persona vio; dos nombres iguales a la vez los frena la única de la base.
 *  - **Nada de más sale.** Lista blanca campo por campo.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeReservas`).
 */

/** Crea un tipo en la sucursal, con su capacidad desde hoy; devuelve su id y si ya existía (la misma clave de creación otra vez). */
export function crearElTipo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tipoId: string; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCrearTipo,
    (p) =>
      d.casosDeUso().crearTipoDeHabitacion(contexto, {
        id: p.claveDeCreacion,
        sucursalId,
        nombre: p.nombre,
        encuadre: p.encuadre,
        capacidad: p.capacidad,
      }),
    (s) => ({ tipoId: s.tipo.id, yaExistia: s.yaExistia }),
  );
}

/** Edita el nombre y el cómo se vende de un tipo de la sucursal, con la versión que la persona vio. */
export function editarElTipo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tipoId: string; version: number }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeEditarTipo,
    (p) =>
      siEsDeLaSucursal([() => esTipoDeLaSucursal(d, contexto, sucursalId, p.tipoId)], () =>
        d.casosDeUso().editarTipoDeHabitacion(contexto, p),
      ),
    (s) => ({ tipoId: s.tipo.id, version: s.tipo.version }),
  );
}

/** Carga una capacidad nueva de un tipo de la sucursal desde un día. */
export function cambiarLaCapacidad(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tipoId: string }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCambiarCapacidad,
    (p) =>
      siEsDeLaSucursal([() => esTipoDeLaSucursal(d, contexto, sucursalId, p.tipoId)], () =>
        d.casosDeUso().cambiarCapacidadDelTipo(contexto, {
          id: p.claveDeCreacion,
          tipoId: p.tipoId,
          vigenteDesde: p.vigenteDesde,
          capacidad: p.capacidad,
        }),
      ),
    (s) => ({ tipoId: s.capacidad.tipoId }),
  );
}

/** Desactiva (`activo: false`) o reactiva (`activo: true`) un tipo de la sucursal; repetirlo es éxito sin escribir. */
export function cambiarElEstadoDelTipo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
  activo: boolean,
): Promise<Respuesta<Readonly<{ tipoId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeUnTipo,
    (p) =>
      siEsDeLaSucursal([() => esTipoDeLaSucursal(d, contexto, sucursalId, p.tipoId)], () =>
        activo
          ? d.casosDeUso().reactivarTipoDeHabitacion(contexto, p)
          : d.casosDeUso().desactivarTipoDeHabitacion(contexto, p),
      ),
    (s) => ({ tipoId: s.tipo.id, yaEstaba: s.yaEstaba }),
  );
}

/** Crea un tipo de la EMPRESA (no es de una sucursal). */
export function crearElTipoDeEmpresa(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tipoDeEmpresaId: string; yaExistia: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeCrearTipoDeEmpresa,
    (p) => d.casosDeUso().crearTipoDeEmpresa(contexto, { id: p.claveDeCreacion, nombre: p.nombre }),
    (s) => ({ tipoDeEmpresaId: s.tipo.id, yaExistia: s.yaExistia }),
  );
}

/** Renombra un tipo de la empresa, con la versión que la persona vio. */
export function editarElTipoDeEmpresa(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tipoDeEmpresaId: string }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeEditarTipoDeEmpresa,
    (p) => d.casosDeUso().editarTipoDeEmpresa(contexto, p),
    (s) => ({ tipoDeEmpresaId: s.tipo.id }),
    traducirErrorDeTipoDeEmpresa,
  );
}

/** Da de baja un tipo de la empresa; repetirlo es éxito sin escribir. */
export function darDeBajaElTipoDeEmpresa(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ tipoDeEmpresaId: string; yaEstaba: boolean }>>> {
  return accionDeReservasDeLaEmpresa(
    d.respuesta,
    crudo,
    leerElPedidoDeUnTipoDeEmpresa,
    (p) => d.casosDeUso().darDeBajaTipoDeEmpresa(contexto, p),
    (s) => ({ tipoDeEmpresaId: s.tipo.id, yaEstaba: s.yaEstaba }),
    traducirErrorDeTipoDeEmpresa,
  );
}

/** Crea una habitación en la sucursal con un tipo de la misma sucursal. */
export function crearLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ habitacionId: string; yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCrearHabitacion,
    (p) =>
      siEsDeLaSucursal([() => esTipoDeLaSucursal(d, contexto, sucursalId, p.tipoId)], () =>
        d.casosDeUso().crearHabitacion(contexto, {
          id: p.claveDeCreacion,
          sucursalId,
          nombre: p.nombre,
          tipoId: p.tipoId,
          horaEntrada: p.horaEntrada,
          horaSalida: p.horaSalida,
        }),
      ),
    (s) => ({ habitacionId: s.habitacion.id, yaExistia: s.yaExistia }),
  );
}

/** Edita el nombre y las horas de una habitación de la sucursal, con la versión que la persona vio. */
export function editarLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ habitacionId: string; version: number }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeEditarHabitacion,
    (p) =>
      siEsDeLaSucursal(
        [() => esHabitacionDeLaSucursal(d, contexto, sucursalId, p.habitacionId)],
        () => d.casosDeUso().editarHabitacion(contexto, p),
      ),
    (s) => ({ habitacionId: s.habitacion.id, version: s.habitacion.version }),
  );
}

/** Pasa una habitación de la sucursal a otro tipo de la misma sucursal desde un día. */
export function moverLaHabitacionDeTipo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ habitacionId: string }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeMoverHabitacion,
    (p) =>
      siEsDeLaSucursal(
        [
          () => esHabitacionDeLaSucursal(d, contexto, sucursalId, p.habitacionId),
          () => esTipoDeLaSucursal(d, contexto, sucursalId, p.tipoId),
        ],
        () =>
          d.casosDeUso().moverHabitacionDeTipo(contexto, {
            id: p.claveDeCreacion,
            habitacionId: p.habitacionId,
            tipoId: p.tipoId,
            vigenteDesde: p.vigenteDesde,
          }),
      ),
    (s) => ({ habitacionId: s.tipo.habitacionId }),
  );
}

/** Da de baja una habitación de la sucursal desde un día, con la versión que la persona vio. */
export function darDeBajaLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ habitacionId: string }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeDarDeBaja,
    (p) =>
      siEsDeLaSucursal(
        [() => esHabitacionDeLaSucursal(d, contexto, sucursalId, p.habitacionId)],
        () => d.casosDeUso().darDeBajaHabitacion(contexto, p),
      ),
    (s) => ({ habitacionId: s.habitacion.id }),
  );
}

/** Reactiva una habitación dada de baja de la sucursal, con la versión que la persona vio. */
export function reactivarLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ habitacionId: string }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeUnaHabitacion,
    (p) =>
      siEsDeLaSucursal(
        [() => esHabitacionDeLaSucursal(d, contexto, sucursalId, p.habitacionId)],
        () => d.casosDeUso().reactivarHabitacion(contexto, p),
      ),
    (s) => ({ habitacionId: s.habitacion.id }),
  );
}
