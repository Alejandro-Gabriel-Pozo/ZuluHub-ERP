import { sql, type Generated, type Kysely } from "kysely";
import type {
  Auditoria,
  ConstanciaSinRepetir,
  LecturaDeConstancias,
} from "../../puertos/auditoria";
import { exigirSinSecretos, type Dato } from "../../puertos/sin-secretos";

/**
 * Puerto de auditoría sobre `auditoria_empresa` (solo inserción; un disparador impide cambiarla).
 * Va en la misma transacción del cambio que describe.
 */
export type AuditoriaDb = {
  auditoria_empresa: {
    id: Generated<string>;
    empresa_id: string;
    actor_persona_id: string | null;
    accion: string;
    entidad: string;
    entidad_id: string;
    antes: string | null;
    despues: string | null;
  };
};

export function crearAuditoriaDePostgres(db: Kysely<AuditoriaDb>): Auditoria {
  return {
    async registrar(registro) {
      const antes = registro.antes ?? null;
      const despues = registro.despues ?? null;
      if (antes !== null) exigirSinSecretos(antes, "auditoría (antes)");
      if (despues !== null) exigirSinSecretos(despues, "auditoría (despues)");
      await db
        .insertInto("auditoria_empresa")
        .values({
          empresa_id: registro.empresaId,
          actor_persona_id: registro.actorPersonaId,
          accion: registro.accion,
          entidad: registro.entidad,
          entidad_id: registro.entidadId,
          antes: antes === null ? null : JSON.stringify(antes),
          despues: despues === null ? null : JSON.stringify(despues),
        })
        .execute();
    },
  };
}

export function crearConstanciaSinRepetirDePostgres(
  db: Kysely<AuditoriaDb>,
): ConstanciaSinRepetir & LecturaDeConstancias {
  const auditoria = crearAuditoriaDePostgres(db);
  return {
    async deLaEntidad(empresaId, accion, entidad, entidadId, desde) {
      const filas = await db
        .selectFrom("auditoria_empresa")
        .select("despues")
        .where("empresa_id", "=", empresaId)
        .where("accion", "=", accion)
        .where("entidad", "=", entidad)
        .where("entidad_id", "=", entidadId)
        // Acota lo que se recorre (índice BRIN de `creado_en`). `desde` viene del reloj de la aplicación: el margen y el `least` cubren la diferencia con el de la base.
        .where(sql<boolean>`creado_en >= least(${desde}::timestamptz, now()) - interval '1 day'`)
        .orderBy("id")
        .execute();
      return filas.map((f) => f.despues as unknown as Readonly<Record<string, Dato>>);
    },
    async registrarSiNoConsta(registro) {
      const ya = await db
        .selectFrom("auditoria_empresa")
        .select("id")
        .where("empresa_id", "=", registro.empresaId)
        .where("accion", "=", registro.accion)
        .where("entidad", "=", registro.entidad)
        .where("entidad_id", "=", registro.entidadId)
        .where("despues", "=", JSON.stringify(registro.despues ?? null))
        // El reloj es el de la base, el mismo que sella `creado_en`; acota lo que se recorre.
        .where(sql<boolean>`creado_en > now() - interval '7 days'`)
        .limit(1)
        .executeTakeFirst();
      if (ya === undefined) await auditoria.registrar(registro);
    },
  };
}
