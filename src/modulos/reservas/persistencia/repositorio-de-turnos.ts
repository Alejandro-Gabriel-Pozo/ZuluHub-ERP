import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** Turnos y la ocupación de franja (0421). La base impide que dos ocupaciones vigentes del mismo recurso se superpongan; acá no se decide nada leyendo. */

export type RecursoDeAgenda = Readonly<{
  id: string;
  sucursalId: string;
  clase: "PROFESIONAL" | "MESA";
  personaId: string | null;
  inactivoDesde: string | null;
}>;

export type Turno = Readonly<{
  id: string;
  sucursalId: string;
  servicioId: string;
  recursoId: string;
  inicio: Date;
  fin: Date;
  cliente: string;
  telefono: string | null;
  estado: "RESERVADO" | "CANCELADO" | "AUSENTE";
  version: number;
}>;

export type NuevaOcupacion = Readonly<{
  sucursalId: string;
  recursoId: string;
  /** De quién es: un turno o la reserva de una mesa. */
  dueno: Readonly<{ tipo: "TURNO"; turnoId: string } | { tipo: "MESA"; reservaDeMesaId: string }>;
  inicio: Date;
  fin: Date;
  /** Una retenida que se cae sola; sin dato, es firme. */
  venceEn?: Date | undefined;
  creadaEn: Date;
}>;

export interface RepositorioDeTurnos {
  /** El recurso de agenda, con su fila tomada `FOR SHARE`: darlo de baja a la vez espera. `null` si no existe. */
  recurso(empresa: EmpresaId, id: string): Promise<RecursoDeAgenda | null>;
  porId(empresa: EmpresaId, id: string): Promise<Turno | null>;
  /** Como `porId`, tomado `FOR UPDATE`. */
  bloquear(empresa: EmpresaId, id: string): Promise<Turno | null>;
  /** `false` si ya hay un turno con ese id (no escribe). */
  insertar(
    empresa: EmpresaId,
    alta: Omit<Turno, "estado" | "version"> & Readonly<{ creadoPor: string; dadoDeAltaEn: Date }>,
  ): Promise<boolean>;
  cancelar(
    empresa: EmpresaId,
    id: string,
    datos: Readonly<{ por: string; en: Date; motivo: string | null }>,
  ): Promise<Turno | null>;
  /** «No vino»: `null` si ya no estaba reservado. */
  ausentar(
    empresa: EmpresaId,
    id: string,
    datos: Readonly<{ por: string; en: Date }>,
  ): Promise<Turno | null>;
  /** Libera las retenidas vencidas a `ahora` que pisan ese tramo: la exclusión de la base no puede mirar la hora. */
  liberarVencidas(
    empresa: EmpresaId,
    recursoId: string,
    inicio: Date,
    fin: Date,
    ahora: Date,
  ): Promise<void>;
  ocupar(empresa: EmpresaId, ocupacion: NuevaOcupacion): Promise<void>;
  /** Libera lo vigente de ese dueño. */
  liberarDelDueno(
    empresa: EmpresaId,
    dueno: Readonly<
      | { tipo: "TURNO"; turnoId: string; motivo: "TURNO_CANCELADO" | "TURNO_AUSENTE" }
      | { tipo: "MESA"; reservaDeMesaId: string; motivo: string }
    >,
    en: Date,
  ): Promise<number>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "servicio_id",
  "recurso_id",
  "inicio",
  "fin",
  "cliente",
  "telefono",
  "estado",
  "version",
] as const;

type FilaDeTurno = Readonly<{
  id: string;
  sucursal_id: string;
  servicio_id: string;
  recurso_id: string;
  inicio: Date;
  fin: Date;
  cliente: string;
  telefono: string | null;
  estado: string;
  version: number;
}>;

const aTurno = (f: FilaDeTurno): Turno => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  servicioId: f.servicio_id,
  recursoId: f.recurso_id,
  inicio: f.inicio,
  fin: f.fin,
  cliente: f.cliente,
  telefono: f.telefono,
  estado: f.estado as Turno["estado"],
  version: f.version,
});

export function crearRepositorioDeTurnos(db: Kysely<ReservasDb>): RepositorioDeTurnos {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("turno").select(COLUMNAS).where("empresa_id", "=", empresa);
  return {
    async recurso(empresa, id) {
      const r = await sql<{
        id: string;
        sucursal_id: string;
        clase: string;
        persona_id: string | null;
        inactivo_desde: string | null;
      }>`
        SELECT r.id, r.sucursal_id, g.clase, g.persona_id, r.inactivo_desde::text AS inactivo_desde
          FROM recurso r
          JOIN recurso_de_agenda g ON g.recurso_id = r.id AND g.empresa_id = r.empresa_id
         WHERE r.empresa_id = ${empresa} AND r.id = ${id} AND r.modelo = 'FRANJA'
           FOR SHARE OF r
      `.execute(db);
      const f = r.rows[0];
      return f === undefined
        ? null
        : {
            id: f.id,
            sucursalId: f.sucursal_id,
            clase: f.clase as RecursoDeAgenda["clase"],
            personaId: f.persona_id,
            inactivoDesde: f.inactivo_desde,
          };
    },
    async porId(empresa, id) {
      const f = await base(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aTurno(f);
    },
    async bloquear(empresa, id) {
      const f = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return f === undefined ? null : aTurno(f);
    },
    async insertar(empresa, a) {
      const f = await db
        .insertInto("turno")
        .values({
          id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          servicio_id: a.servicioId,
          recurso_id: a.recursoId,
          inicio: a.inicio,
          fin: a.fin,
          cliente: a.cliente,
          telefono: a.telefono,
          creado_por: a.creadoPor,
          dado_de_alta_en: a.dadoDeAltaEn,
        })
        // Sin decir cuál: la perdedora de dos altas a la vez puede chocar primero con cualquiera de los índices únicos.
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      return f !== undefined;
    },
    async cancelar(empresa, id, datos) {
      const f = await db
        .updateTable("turno")
        .set({
          estado: "CANCELADO",
          cancelado_por: datos.por,
          cancelado_en: datos.en,
          motivo_de_cancelacion: datos.motivo,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("estado", "=", "RESERVADO")
        .returning(COLUMNAS)
        .executeTakeFirst();
      return f === undefined ? null : aTurno(f);
    },
    async ausentar(empresa, id, datos) {
      const f = await db
        .updateTable("turno")
        .set({ estado: "AUSENTE", ausente_por: datos.por, ausente_en: datos.en })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("estado", "=", "RESERVADO")
        .returning(COLUMNAS)
        .executeTakeFirst();
      return f === undefined ? null : aTurno(f);
    },
    async liberarVencidas(empresa, recursoId, inicio, fin, ahora) {
      await sql`
        UPDATE ocupacion_de_franja SET vigente = false, liberada_en = ${ahora}, motivo_de_liberacion = 'VENCIDA'
         WHERE empresa_id = ${empresa} AND recurso_id = ${recursoId} AND vigente AND vence_en <= ${ahora}
           AND tramo && tstzrange(${inicio}::timestamptz, ${fin}::timestamptz, '[)')
      `.execute(db);
    },
    async ocupar(empresa, o) {
      await sql`
        INSERT INTO ocupacion_de_franja (empresa_id, sucursal_id, recurso_id, tramo, tipo, turno_id, reserva_de_mesa_id, vence_en, creada_en)
        VALUES (${empresa}, ${o.sucursalId}, ${o.recursoId}, tstzrange(${o.inicio}::timestamptz, ${o.fin}::timestamptz, '[)'),
                ${o.dueno.tipo}, ${o.dueno.tipo === "TURNO" ? o.dueno.turnoId : null},
                ${o.dueno.tipo === "MESA" ? o.dueno.reservaDeMesaId : null}, ${o.venceEn ?? null}, ${o.creadaEn})
      `.execute(db);
    },
    async liberarDelDueno(empresa, dueno, en) {
      const r = await db
        .updateTable("ocupacion_de_franja")
        .set({
          vigente: false,
          liberada_en: en,
          motivo_de_liberacion: dueno.motivo,
        })
        .where("empresa_id", "=", empresa)
        .where((eb) =>
          dueno.tipo === "TURNO"
            ? eb("turno_id", "=", dueno.turnoId)
            : eb("reserva_de_mesa_id", "=", dueno.reservaDeMesaId),
        )
        .where("vigente", "=", true)
        .executeTakeFirst();
      return Number(r.numUpdatedRows);
    },
  };
}
