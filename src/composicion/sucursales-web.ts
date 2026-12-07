import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeUsuarios, lecturaDeUsuarios } from "./errores-de-usuarios";
import { entradaDeAltaDeSucursal, entradaDeCambioDeEstadoDeSucursal } from "./entradas-de-sucursal";
import type { Web } from "./web";

/**
 * La pantalla «Sucursales» de /cuenta: la lista de las sucursales de la empresa (activas y desactivadas), el alta de una nueva y desactivar o reactivar una. Vive acá, y no en `apps/web`, por la misma razón que `roles-web.ts`: probarse con la base real sin levantar
 * Next. Misma traducción de errores que Usuarios y Roles (`errores-de-usuarios.ts`): todo rechazo de negocio es el genérico y los de la base salen sin detalle y con referencia.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/sucursales-web.test.ts`):
 *  - **La empresa y quien actúa salen de la sesión**; del navegador solo viaja el nombre (lista blanca en `entradas-de-sucursal.ts`).
 *  - **El permiso es de la consulta o del caso de uso** (`sucursales.ver` y `sucursales.crear`: gerente y administrador; `sucursales.desactivar` y `sucursales.reactivar`: solo el gerente); acá no se decide ninguno.
 *  - **Toda escritura es del caso de uso** (`crearSucursal`, `desactivarSucursal`, `reactivarSucursal`): transacción serializable, idempotente (un doble clic deja UNA sucursal y una «Caja 1»; desactivar o reactivar de nuevo no
 *    escribe ni audita), auditoría en la misma transacción. Nada se borra: desactivar conserva la sucursal y sus asignaciones. Si la sucursal tiene movimiento en su jornada o está en auditoría, o es la última activa, el caso de uso
 *    rechaza (decisión 178) y sale el genérico. Esta capa no agrega reglas.
 *  - **Nada de más sale**: la lista trae solo el id, el nombre y si está activa (lista blanca campo por campo).
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016).
 */

export type DependenciasDeSucursalesWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeEmpresas"]>,
    "crearSucursal" | "desactivarSucursal" | "reactivarSucursal"
  >;
  consultas: () => Pick<ReturnType<Web["consultasDeEmpresas"]>, "listarSucursales">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Una sucursal tal como la dibuja la lista: su id, su nombre y si está activa, nada más. */
export type SucursalParaLaLista = Readonly<{ id: string; nombre: string; activa: boolean }>;

/** Las sucursales de la empresa, activas y desactivadas (`sucursales.ver`), ordenadas por nombre. */
export function listarLasSucursales(
  d: DependenciasDeSucursalesWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly SucursalParaLaLista[]>> {
  return lecturaDeUsuarios(
    d.respuesta,
    () => d.consultas().listarSucursales(contexto, { incluirInactivas: true }),
    (sucursales) => sucursales.map((s) => ({ id: s.id, nombre: s.nombre, activa: s.activa })),
  );
}

/** Lo que devuelve el alta: la sucursal que quedó. `yaExistia: true` NO es un error: el mismo pedido repetido (doble clic, reintento) no escribe ni audita otra vez. */
export type SucursalCreada = Readonly<{ sucursalId: string; yaExistia: boolean }>;

/**
 * Crear una sucursal (`sucursales.crear`). `crudo`: `{ nombre }`. Repetirlo con el mismo nombre (sin distinguir mayúsculas) devuelve la que ya había, sin escribir; el de una DESACTIVADA es el genérico y no escribe nada.
 */
export function crearUnaSucursal(
  d: DependenciasDeSucursalesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<SucursalCreada>> {
  return accionDeUsuarios(
    d.respuesta,
    crudo,
    entradaDeAltaDeSucursal,
    async (entrada) => {
      const r = await d.casosDeUso().crearSucursal(contexto, { nombre: entrada.nombre });
      return r.ok ? ok({ sucursalId: r.valor.sucursalId, yaExistia: r.valor.yaExistia }) : r;
    },
    (salida) => salida,
  );
}

/** Lo que devuelve desactivar o reactivar. `yaEstaba: true` NO es un error: repetir el pedido (doble clic, dos pestañas) no escribe ni audita otra vez. */
export type CambioDeEstadoDeSucursal = Readonly<{ yaEstaba: boolean }>;

/**
 * Desactivar una sucursal (`sucursales.desactivar`: el gerente). `crudo`: `{ sucursalId }`. Nada se borra. Con movimiento en la jornada, en auditoría o siendo la última activa, el caso de uso rechaza y sale el genérico;
 * una sucursal inexistente o de otra empresa también.
 */
export function desactivarUnaSucursal(
  d: DependenciasDeSucursalesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CambioDeEstadoDeSucursal>> {
  return accionDeUsuarios(
    d.respuesta,
    crudo,
    entradaDeCambioDeEstadoDeSucursal,
    async (entrada) => {
      const r = await d.casosDeUso().desactivarSucursal(contexto, entrada);
      return r.ok ? ok({ yaEstaba: r.valor.yaEstabaInactiva }) : r;
    },
    (salida) => salida,
  );
}

/** Reactivar una sucursal desactivada (`sucursales.reactivar`: el gerente). `crudo`: `{ sucursalId }`. Vuelve con su nombre y sus asignaciones como estaban. */
export function reactivarUnaSucursal(
  d: DependenciasDeSucursalesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CambioDeEstadoDeSucursal>> {
  return accionDeUsuarios(
    d.respuesta,
    crudo,
    entradaDeCambioDeEstadoDeSucursal,
    async (entrada) => {
      const r = await d.casosDeUso().reactivarSucursal(contexto, entrada);
      return r.ok ? ok({ yaEstaba: r.valor.yaEstabaActiva }) : r;
    },
    (salida) => salida,
  );
}
