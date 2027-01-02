import { nombreDeGrupoDesdeTexto } from "../../../primitivas/texto/nombre-de-grupo-de-sucursales";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Un grupo de sucursales es un nombre para un conjunto de sucursales de UNA empresa. Solo sirve para marcarlas juntas en «Vincular sucursales»: no hereda ni propaga nada y no
 * cambia ningún permiso, alcance ni tope (DEC-CAT-082: el catálogo compartido no se generaliza).
 */
export type GrupoDeSucursales = Readonly<{
  id: string;
  nombre: string;
  activo: boolean;
  version: number;
  sucursalIds: readonly string[];
}>;

export const MINIMO_DE_SUCURSALES_DE_UN_GRUPO = 2;
/** Tope de entrada (SUPUESTO, DEC-CAT-101). No es el de sucursales vinculadas de una tarifa: ese lo decide `tarifas` al vincular. */
export const MAXIMO_DE_SUCURSALES_DE_UN_GRUPO = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ErrorDeGrupo =
  "NOMBRE_DE_GRUPO_INVALIDO" | "SUCURSALES_DE_GRUPO_INVALIDAS" | "DEMASIADAS_SUCURSALES_EN_GRUPO";

/** El nombre normalizado y las sucursales (ids válidos, sin repetir, en orden) que se van a guardar. */
export function grupoValido(
  nombre: unknown,
  sucursalIds: unknown,
): Resultado<Readonly<{ nombre: string; sucursalIds: readonly string[] }>, ErrorDeGrupo> {
  const limpio = typeof nombre === "string" ? nombreDeGrupoDesdeTexto(nombre) : null;
  if (limpio === null || !limpio.ok) return err("NOMBRE_DE_GRUPO_INVALIDO");
  if (!Array.isArray(sucursalIds)) return err("SUCURSALES_DE_GRUPO_INVALIDAS");
  const ids = sucursalIds.map((id) => (typeof id === "string" ? id.toLowerCase() : ""));
  if (ids.length > MAXIMO_DE_SUCURSALES_DE_UN_GRUPO) return err("DEMASIADAS_SUCURSALES_EN_GRUPO");
  if (
    ids.length < MINIMO_DE_SUCURSALES_DE_UN_GRUPO ||
    !ids.every((id) => UUID.test(id)) ||
    new Set(ids).size !== ids.length
  ) {
    return err("SUCURSALES_DE_GRUPO_INVALIDAS");
  }
  return ok({ nombre: limpio.valor, sucursalIds: ids.sort() });
}

export const mismasSucursales = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();
