import type { EmpresaId, PersonaId } from "../primitivas/identificadores/marca";
import type { Dato } from "./sin-secretos";

/**
 * Puerto de auditoría por empresa. El registro se escribe en la MISMA transacción del cambio que
 * describe (solo inserción: nada se corrige ni se borra). No lleva secretos: ni el token ni su hash.
 */
export type RegistroDeAuditoria = Readonly<{
  empresaId: EmpresaId;
  /** `null`: lo hizo el sistema. */
  actorPersonaId: PersonaId | null;
  accion: string;
  entidad: string;
  entidadId: string;
  antes?: Readonly<Record<string, Dato>> | null;
  despues?: Readonly<Record<string, Dato>> | null;
}>;

export interface Auditoria {
  registrar(registro: RegistroDeAuditoria): Promise<void>;
}

/** Lo que ya quedó anotado de una entidad, en orden de alta (por `id`): para las constancias que además son el dato (el conteo ciego de la caja). */
export interface LecturaDeConstancias {
  deLaEntidad(
    empresaId: RegistroDeAuditoria["empresaId"],
    accion: string,
    entidad: string,
    entidadId: string,
    desde: Date,
  ): Promise<readonly Readonly<Record<string, Dato>>[]>;
}

export interface ConstanciaSinRepetir {
  /**
   * Deja la constancia salvo que ya haya otra igual de esta semana (misma empresa, acción, entidad y `despues`): para lo que la pantalla vuelve a mandar solo. No es un candado por sí solo:
   * quien llama corre en una transacción serializable, así que de dos iguales a la vez una se repite y ya ve la otra.
   */
  registrarSiNoConsta(registro: RegistroDeAuditoria): Promise<void>;
}
