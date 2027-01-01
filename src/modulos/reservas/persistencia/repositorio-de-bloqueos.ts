import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ReservasDb } from "./esquema";

export type Bloqueo = Readonly<{
  id: string;
  sucursalId: string;
  habitacionId: string;
  /** La primera noche bloqueada. */
  desde: string;
  /** El primer día libre otra vez (la noche de ese día NO se bloquea). Sin fin, el tope del módulo. */
  hasta: string;
  /** `HH:MM` de Argentina; `null` en uno por noches (y en el inicio opcional de uno sin fin). */
  horaDesde: string | null;
  horaHasta: string | null;
  sinFin: boolean;
  motivo: string;
  creadoPor: string;
  /** Desde esta noche vuelve a estar libre; `null` si no se levantó. */
  levantadoDesde: string | null;
  levantadoPor: string | null;
  version: number;
}>;

export type AltaDeBloqueo = Readonly<{
  id: string;
  sucursalId: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  horaDesde: string | null;
  horaHasta: string | null;
  sinFin: boolean;
  motivo: string;
  creadoPor: string;
  dadoDeAltaEn: Date;
}>;

export type AltaDeOcupacion = Readonly<{
  sucursalId: string;
  habitacionId: string;
  bloqueoId: string;
  desde: string;
  hasta: string;
  creadaEn: Date;
}>;

export type NochesBloqueadas = Readonly<{ desde: string; hasta: string; motivo: string }>;

export type BloqueoDeLaLista = Bloqueo &
  Readonly<{
    /** El nombre de la habitación bloqueada. */
    habitacion: string;
    /** Las noches que cubre el bloqueo cargado (`hasta` − `desde`; la base las cuenta). */
    noches: number;
  }>;

/**
 * Los bloqueos de habitación y la ocupación de agenda que los respalda (0172). El alta es `INSERT ... ON CONFLICT DO NOTHING` sobre el id que manda la pantalla. La base impide que dos
 * ocupaciones vigentes de una habitación se superpongan (exclusión): quien inserta una ocupación sobre noches ocupadas recibe esa violación, no una lectura previa. Un bloqueo se levanta
 * UNA vez (con quién y cuándo); no se borra nada.
 */
export interface RepositorioDeBloqueos {
  /** `undefined` si ya había un bloqueo con ese id. */
  insertar(empresa: EmpresaId, alta: AltaDeBloqueo): Promise<Bloqueo | undefined>;
  /** Las noches de la ocupación, `[desde, hasta)`. Una superposición con otra ocupación vigente de la habitación sale como `Superposicion`. */
  ocupar(empresa: EmpresaId, ocupacion: AltaDeOcupacion): Promise<void>;
  porId(empresa: EmpresaId, id: string): Promise<Bloqueo | null>;
  /** El bloqueo tomado `FOR UPDATE`: dos levantamientos a la vez sobre él se serializan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Bloqueo | null>;
  /** `null` si ya estaba levantado (nada cambia). */
  levantar(
    empresa: EmpresaId,
    id: string,
    levantado: Readonly<{ desde: string; por: string; en: Date }>,
  ): Promise<Bloqueo | null>;
  /** Pasa a liberadas todas las ocupaciones vigentes del bloqueo; devuelve cuántas. */
  liberarOcupaciones(empresa: EmpresaId, bloqueoId: string, en: Date): Promise<number>;
  /** Lo bloqueado POR NOCHES (sin hora ni «sin fin») de esa habitación dentro de `[desde, hasta)`, recortado a ese rango y por fecha, con el motivo de cada bloqueo. */
  sobreLasNoches(
    empresa: EmpresaId,
    habitacionId: string,
    desde: string,
    hasta: string,
  ): Promise<readonly NochesBloqueadas[]>;
  /** Los de hora o sin fin, sin levantar, de esa habitación que empiezan antes de `hasta` y cuyo fin es posterior a `finDespuesDe` (sin fin, siempre), por inicio. */
  porHoraDeLaHabitacion(
    empresa: EmpresaId,
    habitacionId: string,
    finDespuesDe: Date,
    hasta: Date,
  ): Promise<readonly Bloqueo[]>;
  /** El bloqueo con hora o sin fin, sin levantar, que está vigente en `ahora` en esa habitación; `null` si no hay. */
  vigenteAhora(empresa: EmpresaId, habitacionId: string, ahora: Date): Promise<Bloqueo | null>;
  /** Los bloqueos de las sucursales dadas (`null` = todas), con el nombre de la habitación. Vigentes (sin levantar y sin terminar: con noches por delante a `hoy`, o con un fin posterior a `ahora`) y, si se piden, los levantados. */
  listar(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
    incluirLevantados: boolean,
    hoy: string,
    ahora: Date,
    /** Si se pide, además los de hora sin levantar cuyo fin cayó en `(terminadosDesde, ahora]`. */
    terminadosDesde?: Date,
  ): Promise<readonly BloqueoDeLaLista[]>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "recurso_id",
  sql<string>`desde::text`.as("desde"),
  sql<string>`hasta::text`.as("hasta"),
  sql<string | null>`to_char(hora_desde, 'HH24:MI')`.as("hora_desde"),
  sql<string | null>`to_char(hora_hasta, 'HH24:MI')`.as("hora_hasta"),
  "sin_fin",
  "motivo",
  "creado_por",
  sql<string | null>`levantado_desde::text`.as("levantado_desde"),
  "levantado_por",
  "version",
] as const;

type Fila = {
  id: string;
  sucursal_id: string;
  recurso_id: string;
  desde: string;
  hasta: string;
  hora_desde: string | null;
  hora_hasta: string | null;
  sin_fin: boolean;
  motivo: string;
  creado_por: string;
  levantado_desde: string | null;
  levantado_por: string | null;
  version: number;
};

const aBloqueo = (f: Fila): Bloqueo => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  habitacionId: f.recurso_id,
  desde: f.desde,
  hasta: f.hasta,
  horaDesde: f.hora_desde,
  horaHasta: f.hora_hasta,
  sinFin: f.sin_fin,
  motivo: f.motivo,
  creadoPor: f.creado_por,
  levantadoDesde: f.levantado_desde,
  levantadoPor: f.levantado_por,
  version: f.version,
});

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeBloqueos(db: Kysely<ReservasDb>): RepositorioDeBloqueos {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("bloqueo").select(COLUMNAS).where("empresa_id", "=", empresa);
  return {
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("bloqueo")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          recurso_id: alta.habitacionId,
          desde: alta.desde,
          hasta: alta.hasta,
          hora_desde: alta.horaDesde,
          hora_hasta: alta.horaHasta,
          sin_fin: alta.sinFin,
          motivo: alta.motivo,
          creado_por: alta.creadoPor,
          dado_de_alta_en: alta.dadoDeAltaEn,
        })
        // Solo el id repetido se ignora: dos horarios que se pisan tienen que salir como error (un `DO NOTHING` sin blanco también se tragaría esa exclusión).
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aBloqueo(fila);
    },
    async ocupar(empresa, o) {
      await db
        .insertInto("ocupacion_de_agenda")
        .values({
          empresa_id: empresa,
          sucursal_id: o.sucursalId,
          recurso_id: o.habitacionId,
          noches: sql<string>`daterange(${o.desde}::date, ${o.hasta}::date, '[)')`,
          bloqueo_id: o.bloqueoId,
          creada_en: o.creadaEn,
        })
        .execute();
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aBloqueo(fila);
    },
    async bloquear(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aBloqueo(fila);
    },
    async levantar(empresa, id, l) {
      const fila = await db
        .updateTable("bloqueo")
        .set({ levantado_desde: l.desde, levantado_por: l.por, levantado_en: l.en })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("levantado_desde", "is", null)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aBloqueo(fila);
    },
    async liberarOcupaciones(empresa, bloqueoId, en) {
      const filas = await db
        .updateTable("ocupacion_de_agenda")
        .set({ vigente: false, liberada_en: en, motivo_de_liberacion: "BLOQUEO_LEVANTADO" })
        .where("empresa_id", "=", empresa)
        .where("bloqueo_id", "=", bloqueoId)
        .where("vigente", "=", true)
        .returning("id")
        .execute();
      return filas.length;
    },
    async sobreLasNoches(empresa, habitacionId, desde, hasta) {
      const r = await sql<NochesBloqueadas>`
        SELECT greatest(lower(o.noches), ${desde}::date)::text AS desde, least(upper(o.noches), ${hasta}::date)::text AS hasta, b.motivo AS motivo
          FROM ocupacion_de_agenda o
          JOIN bloqueo b ON b.id = o.bloqueo_id AND b.empresa_id = o.empresa_id
         WHERE o.empresa_id = ${empresa} AND o.recurso_id = ${habitacionId} AND o.vigente
           AND b.hora_desde IS NULL AND NOT b.sin_fin
           AND o.noches && daterange(${desde}::date, ${hasta}::date, '[)')
         ORDER BY 1, b.id
      `.execute(db);
      return r.rows;
    },
    async porHoraDeLaHabitacion(empresa, habitacionId, finDespuesDe, hasta) {
      const filas = await base(empresa)
        .where("recurso_id", "=", habitacionId)
        .where("levantado_desde", "is", null)
        .where((eb) => eb.or([eb("sin_fin", "=", true), eb("hora_desde", "is not", null)]))
        .where(
          sql<boolean>`timezone(${ZONA_DE_ARGENTINA}, desde + coalesce(hora_desde, time '00:00')) < ${hasta}
            AND (sin_fin OR timezone(${ZONA_DE_ARGENTINA}, hasta + hora_hasta) > ${finDespuesDe})`,
        )
        .orderBy("desde")
        .orderBy(sql`hora_desde nulls first`)
        .orderBy("id")
        .execute();
      return filas.map(aBloqueo);
    },
    async vigenteAhora(empresa, habitacionId, ahora) {
      const fila = await base(empresa)
        .where("recurso_id", "=", habitacionId)
        .where("levantado_desde", "is", null)
        .where((eb) => eb.or([eb("sin_fin", "=", true), eb("hora_desde", "is not", null)]))
        .where(
          sql<boolean>`timezone(${ZONA_DE_ARGENTINA}, desde + coalesce(hora_desde, time '00:00')) <= ${ahora}
            AND (sin_fin OR timezone(${ZONA_DE_ARGENTINA}, hasta + hora_hasta) > ${ahora})`,
        )
        .orderBy("id")
        .executeTakeFirst();
      return fila === undefined ? null : aBloqueo(fila);
    },
    async listar(empresa, sucursales, incluirLevantados, hoy, ahora, terminadosDesde) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("bloqueo as b")
        .innerJoin("recurso as r", (join) =>
          join
            .onRef("r.id", "=", "b.recurso_id")
            .onRef("r.empresa_id", "=", "b.empresa_id")
            .onRef("r.sucursal_id", "=", "b.sucursal_id"),
        )
        .select([
          "b.id as id",
          "b.sucursal_id as sucursal_id",
          "b.recurso_id as recurso_id",
          sql<string>`b.desde::text`.as("desde"),
          sql<string>`b.hasta::text`.as("hasta"),
          sql<string | null>`to_char(b.hora_desde, 'HH24:MI')`.as("hora_desde"),
          sql<string | null>`to_char(b.hora_hasta, 'HH24:MI')`.as("hora_hasta"),
          "b.sin_fin as sin_fin",
          "b.motivo as motivo",
          "b.creado_por as creado_por",
          sql<string | null>`b.levantado_desde::text`.as("levantado_desde"),
          "b.levantado_por as levantado_por",
          "b.version as version",
          "r.nombre as habitacion",
          sql<number>`(b.hasta - b.desde)::int`.as("noches"),
        ])
        .where("b.empresa_id", "=", empresa);
      if (sucursales !== null) consulta = consulta.where("b.sucursal_id", "in", sucursales);
      // Con hora, el fin es un instante (uno de 6 horas no tiene ninguna noche por delante); por noches, el día `hasta`.
      const sinTerminar = sql<boolean>`CASE WHEN b.sin_fin THEN true
        WHEN b.hora_hasta IS NULL THEN b.hasta > ${hoy}::date
        ELSE timezone(${ZONA_DE_ARGENTINA}, b.hasta + b.hora_hasta) > ${ahora} END`;
      consulta = consulta.where((eb) => {
        const deLaLista = [eb.and([eb("b.levantado_desde", "is", null), sinTerminar])];
        // Como siempre: con levantados, todos ellos (también los que ya pasaron su fin).
        if (incluirLevantados) deLaLista.push(eb("b.levantado_desde", "is not", null));
        if (terminadosDesde !== undefined) {
          deLaLista.push(
            eb.and([
              eb("b.levantado_desde", "is", null),
              sql<boolean>`b.hora_hasta IS NOT NULL
                AND timezone(${ZONA_DE_ARGENTINA}, b.hasta + b.hora_hasta) > ${terminadosDesde}
                AND timezone(${ZONA_DE_ARGENTINA}, b.hasta + b.hora_hasta) <= ${ahora}`,
            ]),
          );
        }
        return eb.or(deLaLista);
      });
      const filas = await consulta
        .orderBy("b.desde")
        .orderBy(sql`b.hora_desde nulls first`)
        .orderBy(sql`lower(r.nombre)`)
        .orderBy("b.id")
        .execute();
      return filas.map((f) => ({ ...aBloqueo(f), habitacion: f.habitacion, noches: f.noches }));
    },
  };
}
