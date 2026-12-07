import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  crearUnaSucursal,
  desactivarUnaSucursal,
  listarLasSucursales,
  reactivarUnaSucursal,
  type DependenciasDeSucursalesWeb,
  type SucursalParaLaLista,
} from "../../../src/composicion/sucursales-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTAS_DE_CUENTA } from "../ui/plantillas/sesion/rutas-de-cuenta";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { ofertaDe, permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * La pantalla «Sucursales» de /cuenta: la lista, el alta y desactivar o reactivar. Finas a propósito (ADR-015, punto 2): reciben el contexto que ya resolvió la página (la empresa y la persona salen de la SESIÓN, nunca de la dirección ni de un
 * formulario) y llaman a `src/composicion/sucursales-web.ts`, donde se prueba el resto. El permiso lo decide el servidor dentro de la consulta o del caso de uso: la pantalla no valida nada.
 * Cómo se repite el alta sin duplicar: el caso de uso es idempotente por nombre (un doble toque o un reintento devuelven la misma sucursal). Chequeo: `test/integracion/sucursales-web.test.ts`.
 */

const dependencias: DependenciasDeSucursalesWeb = {
  casosDeUso: web.casosDeUsoDeEmpresas,
  consultas: web.consultasDeEmpresas,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Las sucursales de la empresa, activas y desactivadas. */
export function cargarLasSucursales(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly SucursalParaLaLista[]>> {
  return listarLasSucursales(dependencias, contexto);
}

/** Qué botones de la lista se ofrecen a quien mira. */
export type OfertasDeSucursales = Readonly<{
  crear: boolean;
  desactivar: boolean;
  reactivar: boolean;
}>;

/**
 * ¿La persona puede crear, desactivar y reactivar sucursales? Son las ofertas de `sucursales.crear`, `sucursales.desactivar` y `sucursales.reactivar` que el servidor calcula con `ofertaDe`. Si no se pudieron leer los permisos,
 * todo `false` (cierra, no abre). Ocultar no es autorizar: cada caso de uso vuelve a pasar por el guard dentro de su transacción.
 */
export async function ofertasDeSucursales(
  contexto: ContextoOperativo,
): Promise<OfertasDeSucursales> {
  const permisos = await permisosDeLaPersona(contexto);
  if (permisos === null) return { crear: false, desactivar: false, reactivar: false };
  return {
    crear: ofertaDe("sucursales.crear", permisos).permitida,
    desactivar: ofertaDe("sucursales.desactivar", permisos).permitida,
    reactivar: ofertaDe("sucursales.reactivar", permisos).permitida,
  };
}

/** Crear una sucursal. Del formulario solo se toma el nombre. Devuelve si quedó (la nueva o, en un doble toque, la que ya había) o el error ya traducido. Vuelve a pedir la lista en cualquier caso. */
export async function crearUnaSucursalNueva(
  datos: unknown,
): Promise<Readonly<{ error: ResultadoDeAccion["error"]; creada: boolean }>> {
  const nombre =
    datos instanceof FormData && typeof datos.get("nombre") === "string"
      ? (datos.get("nombre") as string)
      : undefined;
  const respuesta = await conLaEmpresa((contexto) =>
    crearUnaSucursal(dependencias, contexto, { nombre }),
  );
  revalidatePath(RUTAS_DE_CUENTA.sucursales);
  return respuesta.ok ? { error: null, creada: true } : { error: respuesta.error, creada: false };
}

/**
 * Desactivar o reactivar la sucursal de una fila. El id lo liga la acción con `.bind` (Next lo cifra); del navegador no viaja nada más. La empresa y la persona salen de la sesión. Repetirlo (doble toque, dos pestañas) no
 * escribe ni audita de nuevo. Vuelve a pedir la lista en cualquier caso.
 */
export async function cambiarElEstadoDeUnaSucursal(
  sucursalId: string,
  cambio: "DESACTIVAR" | "REACTIVAR",
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    cambio === "DESACTIVAR"
      ? desactivarUnaSucursal(dependencias, contexto, { sucursalId })
      : reactivarUnaSucursal(dependencias, contexto, { sucursalId }),
  );
  revalidatePath(RUTAS_DE_CUENTA.sucursales);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}
