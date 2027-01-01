import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDePerfilDesdeTexto } from "./nombre-de-perfil";

/**
 * Los perfiles de rubro (0450): qué se puede publicar y qué se puede asignar a una empresa. Dominio puro.
 * Publicar es una versión nueva; asignar es una fila nueva («la última decisión manda»). El `numeroEsperado`
 * es el número de la última versión (o asignación) que vio quien decide, o `null` si no había ninguna.
 */

/** Cuántos perfiles combina una empresa como máximo (la base repite: `perfil_de_empresa_perfiles_ck`). */
export const MAXIMO_DE_PERFILES_POR_EMPRESA = 5;

const CODIGO = /^[a-z][a-z0-9_]{1,39}$/;

export type ErrorAlDecidirPublicacion =
  | "CODIGO_DE_PERFIL_INVALIDO"
  | "NOMBRE_DE_PERFIL_INVALIDO"
  | "MOTIVO_OBLIGATORIO"
  | "MODULO_DESCONOCIDO"
  | "VERSION_DESACTUALIZADA";

export type PublicacionDePerfil = Readonly<{
  codigo: string;
  nombre: string;
  modulos: readonly string[];
  motivo: string;
  numeroEsperado: number | null;
}>;

/** El número de la versión nueva y sus módulos sin repetir y ordenados. */
export function decidirPublicacionDePerfil(
  pedido: PublicacionDePerfil,
  actual: Readonly<{ numero: number }> | null,
  modulosDelSistema: ReadonlySet<string>,
): Resultado<
  Readonly<{ numero: number; modulos: readonly string[]; motivo: string }>,
  ErrorAlDecidirPublicacion
> {
  if (!CODIGO.test(pedido.codigo)) return err("CODIGO_DE_PERFIL_INVALIDO");
  const nombre = nombreDePerfilDesdeTexto(pedido.nombre);
  if (!nombre.ok) return err("NOMBRE_DE_PERFIL_INVALIDO");
  const motivo = pedido.motivo.trim();
  if (motivo === "") return err("MOTIVO_OBLIGATORIO");
  if (pedido.modulos.some((modulo) => !modulosDelSistema.has(modulo))) {
    return err("MODULO_DESCONOCIDO");
  }
  if ((actual?.numero ?? null) !== pedido.numeroEsperado) return err("VERSION_DESACTUALIZADA");
  return ok({
    numero: (actual?.numero ?? 0) + 1,
    modulos: [...new Set(pedido.modulos)].sort(),
    motivo,
  });
}

export type ErrorAlDecidirAsignacion =
  | "MOTIVO_OBLIGATORIO"
  | "PERFILES_REPETIDOS"
  | "DEMASIADOS_PERFILES"
  | "PERFIL_NO_ENCONTRADO"
  | "VERSION_DESACTUALIZADA";

export type AsignacionDePerfiles = Readonly<{
  /** En orden: si dos perfiles cambian la misma palabra gana el primero. Vacía: la empresa queda sin perfil. */
  perfiles: readonly string[];
  motivo: string;
  numeroEsperado: number | null;
}>;

export function decidirAsignacionDePerfiles(
  pedido: AsignacionDePerfiles,
  actual: Readonly<{ numero: number }> | null,
  publicados: ReadonlySet<string>,
): Resultado<Readonly<{ numero: number; motivo: string }>, ErrorAlDecidirAsignacion> {
  const motivo = pedido.motivo.trim();
  if (motivo === "") return err("MOTIVO_OBLIGATORIO");
  if (new Set(pedido.perfiles).size !== pedido.perfiles.length) return err("PERFILES_REPETIDOS");
  if (pedido.perfiles.length > MAXIMO_DE_PERFILES_POR_EMPRESA) return err("DEMASIADOS_PERFILES");
  if (pedido.perfiles.some((codigo) => !publicados.has(codigo))) return err("PERFIL_NO_ENCONTRADO");
  if ((actual?.numero ?? null) !== pedido.numeroEsperado) return err("VERSION_DESACTUALIZADA");
  return ok({ numero: (actual?.numero ?? 0) + 1, motivo });
}
