import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** Lo que las pantallas de Turnos leen. Solo lee y no bloquea filas: quien decide al guardar es el caso de uso. */

export type TurnoDeLaAgenda = Readonly<{
  id: string;
  sucursalId: string;
  servicioId: string;
  servicio: string;
  recursoId: string;
  profesional: string;
  /** El usuario que es ese profesional: decide si la agenda es «la propia». */
  personaId: string | null;
  inicio: Date;
  fin: Date;
  cliente: string;
  telefono: string | null;
  estado: "RESERVADO" | "AUSENTE";
}>;

export type ProfesionalDeLaLista = Readonly<{
  id: string;
  nombre: string;
  personaId: string | null;
  bajaDesde: string | null;
  activoDesde: string;
  version: number;
}>;

export type ServicioDeLaLista = Readonly<{
  id: string;
  nombre: string;
  duracionMinutos: number;
  productoId: string | null;
  senaFija: string | null;
  senaPorcentaje: number | null;
  moneda: string;
  activo: boolean;
  version: number;
  quienes: readonly Readonly<{ recursoId: string; orden: number; activo: boolean }>[];
}>;

export type FiltroDeTurnos = Readonly<{
  recursoId?: string | undefined;
  servicioId?: string | undefined;
  sucursalId?: string | undefined;
  /** Solo los que terminan después de este instante. */
  terminanDespuesDe: Date;
  /** Solo los que empiezan en o después de este instante. */
  empiezanDesde?: Date | undefined;
  /** Solo los que empiezan antes de este instante. */
  empiezanAntesDe?: Date | undefined;
  /** Además de los reservados, los marcados «No vino». */
  conAusentes?: boolean | undefined;
}>;

export interface RepositorioDeAgenda {
  /** En orden de hora y de profesional. Los cancelados no salen. */
  turnos(empresa: EmpresaId, filtro: FiltroDeTurnos): Promise<readonly TurnoDeLaAgenda[]>;
  profesionales(empresa: EmpresaId, sucursalId: string): Promise<readonly ProfesionalDeLaLista[]>;
  servicios(empresa: EmpresaId, sucursalId: string): Promise<readonly ServicioDeLaLista[]>;
}

export function crearRepositorioDeAgenda(db: Kysely<ReservasDb>): RepositorioDeAgenda {
  return {
    async turnos(empresa, f) {
      const r = await sql<{
        id: string;
        sucursal_id: string;
        servicio_id: string;
        servicio: string;
        recurso_id: string;
        profesional: string;
        persona_id: string | null;
        inicio: Date;
        fin: Date;
        cliente: string;
        telefono: string | null;
        estado: TurnoDeLaAgenda["estado"];
      }>`
        SELECT t.id, t.sucursal_id, t.servicio_id, s.nombre AS servicio, t.recurso_id, r.nombre AS profesional,
               g.persona_id, t.inicio, t.fin, t.cliente, t.telefono, t.estado
          FROM turno t
          JOIN servicio_de_turno s ON s.id = t.servicio_id AND s.empresa_id = t.empresa_id
          JOIN recurso r ON r.id = t.recurso_id AND r.empresa_id = t.empresa_id
          JOIN recurso_de_agenda g ON g.recurso_id = t.recurso_id AND g.empresa_id = t.empresa_id
         WHERE t.empresa_id = ${empresa}
           AND t.estado IN ('RESERVADO', ${f.conAusentes === true ? "AUSENTE" : "RESERVADO"})
           AND t.fin > ${f.terminanDespuesDe}
           ${f.empiezanDesde === undefined ? sql`` : sql`AND t.inicio >= ${f.empiezanDesde}`}
           ${f.empiezanAntesDe === undefined ? sql`` : sql`AND t.inicio < ${f.empiezanAntesDe}`}
           ${f.sucursalId === undefined ? sql`` : sql`AND t.sucursal_id = ${f.sucursalId}`}
           ${f.recursoId === undefined ? sql`` : sql`AND t.recurso_id = ${f.recursoId}`}
           ${f.servicioId === undefined ? sql`` : sql`AND t.servicio_id = ${f.servicioId}`}
         ORDER BY t.inicio, r.nombre, t.id
      `.execute(db);
      return r.rows.map(({ sucursal_id, servicio_id, recurso_id, persona_id, ...t }) => ({
        ...t,
        sucursalId: sucursal_id,
        servicioId: servicio_id,
        recursoId: recurso_id,
        personaId: persona_id,
      }));
    },
    async profesionales(empresa, sucursalId) {
      const r = await sql<{
        id: string;
        nombre: string;
        persona_id: string | null;
        baja_desde: string | null;
        activo_desde: string;
        version: number;
      }>`
        SELECT r.id, r.nombre, g.persona_id, r.inactivo_desde::text AS baja_desde,
               r.activo_desde::text AS activo_desde, r.version
          FROM recurso_de_agenda g
          JOIN recurso r ON r.id = g.recurso_id AND r.empresa_id = g.empresa_id
         WHERE g.empresa_id = ${empresa} AND g.sucursal_id = ${sucursalId} AND g.clase = 'PROFESIONAL'
         ORDER BY r.nombre, r.id
      `.execute(db);
      return r.rows.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        personaId: p.persona_id,
        bajaDesde: p.baja_desde,
        activoDesde: p.activo_desde,
        version: p.version,
      }));
    },
    async servicios(empresa, sucursalId) {
      const servicios = await db
        .selectFrom("servicio_de_turno")
        .select([
          "id",
          "nombre",
          "duracion_minutos",
          "producto_id",
          "sena_fija",
          "sena_porcentaje",
          "moneda",
          "activo",
          "version",
        ])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .orderBy("nombre")
        .orderBy("id")
        .execute();
      const quienes = await db
        .selectFrom("profesional_de_servicio")
        .select(["servicio_id", "recurso_id", "orden", "activo"])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .orderBy("orden")
        .orderBy("recurso_id")
        .execute();
      return servicios.map((s) => ({
        id: s.id,
        nombre: s.nombre,
        duracionMinutos: s.duracion_minutos,
        productoId: s.producto_id,
        senaFija: s.sena_fija,
        senaPorcentaje: s.sena_porcentaje,
        moneda: s.moneda,
        activo: s.activo,
        version: s.version,
        quienes: quienes
          .filter((q) => q.servicio_id === s.id)
          .map((q) => ({ recursoId: q.recurso_id, orden: q.orden, activo: q.activo })),
      }));
    },
  };
}
