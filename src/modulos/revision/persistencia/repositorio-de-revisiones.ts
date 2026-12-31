import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";

/** Las marcas y desmarcas (0274): solo se agregan. */
/** El mayor número de marcas y desmarcas de un mismo registro: el CHECK `revision_de_excepcion_numero_ck` de 0274. */
export const MAXIMO_DE_MARCAS = 1000;

export type RevisionNueva = Readonly<{
  empresa: EmpresaId;
  auditoriaId: string;
  numero: number;
  revisada: boolean;
  persona: PersonaId;
  clave: string;
  huella: string;
}>;

export interface RepositorioDeRevisiones {
  /** La huella guardada con esa clave, o `null`. */
  huellaDeLaClave(empresa: EmpresaId, clave: string): Promise<string | null>;
  /** `false`: no se agregó porque ya había una fila con ese número o con esa clave (otro pedido ganó). */
  agregar(revision: RevisionNueva): Promise<boolean>;
}

export function crearRepositorioDeRevisiones<DB>(db: Kysely<DB>): RepositorioDeRevisiones {
  return {
    async huellaDeLaClave(empresa, clave) {
      const r = await sql<{ huella: string }>`
        select huella from revision_de_excepcion
         where empresa_id = ${empresa} and clave_idempotencia = ${clave}`.execute(db);
      return r.rows[0]?.huella ?? null;
    },
    async agregar(v) {
      // `on conflict do nothing`: el que llega segundo espera al primero y no inserta; no es un error de base.
      const r = await sql<{ numero: number }>`
        insert into revision_de_excepcion (empresa_id, auditoria_id, numero, revisada, hecha_por, clave_idempotencia, huella)
        values (${v.empresa}, ${v.auditoriaId}::bigint, ${v.numero}, ${v.revisada}, ${v.persona}, ${v.clave}, ${v.huella})
        on conflict do nothing
        returning numero`.execute(db);
      return r.rows.length === 1;
    },
  };
}
