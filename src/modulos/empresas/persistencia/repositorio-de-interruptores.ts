import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { EmpresasDb } from "./repositorios";

/** Lo que cada empresa encendió o apagó (0322): filas de solo alta; rige la de mayor número. */
export type Interruptor = Readonly<{ numero: number; encendido: boolean }>;

export interface RepositorioDeInterruptores {
  /** El último cambio, o `null` si nunca se tocó (apagado). */
  ultimo(empresa: EmpresaId, clave: string): Promise<Interruptor | null>;
  insertar(
    empresa: EmpresaId,
    cambio: Readonly<{ clave: string; numero: number; encendido: boolean; cambiadoPor: string }>,
  ): Promise<void>;
}

export function crearRepositorioDeInterruptores(
  db: Kysely<EmpresasDb>,
): RepositorioDeInterruptores {
  return {
    async ultimo(empresa, clave) {
      const f = await db
        .selectFrom("interruptor_de_empresa")
        .select(["numero", "encendido"])
        .where("empresa_id", "=", empresa)
        .where("clave", "=", clave)
        .orderBy("numero", "desc")
        .limit(1)
        .executeTakeFirst();
      return f ?? null;
    },
    async insertar(empresa, c) {
      await db
        .insertInto("interruptor_de_empresa")
        .values({
          empresa_id: empresa,
          clave: c.clave,
          numero: c.numero,
          encendido: c.encendido,
          cambiado_por: c.cambiadoPor,
        })
        .execute();
    },
  };
}
