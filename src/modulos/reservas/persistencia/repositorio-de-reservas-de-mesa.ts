import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** Reservas de mesa y su configuración (0430, 0431). La superposición la impide la base (`ocupacion_de_franja`); acá no se decide nada leyendo. Filtra siempre por la empresa. */

export type EstadoDeReservaDeMesa = "CONFIRMADA" | "SENTADA" | "CANCELADA" | "NO_VINO";

export type ReservaDeMesa = Readonly<{
  id: string;
  sucursalId: string;
  /** El recurso de la mesa: tiene el mismo id que la mesa. */
  mesaId: string;
  inicio: Date;
  fin: Date;
  comensales: number | null;
  titular: string;
  telefono: string | null;
  estado: EstadoDeReservaDeMesa;
  /** La cuenta del salón de una reserva sentada. */
  cuentaId: string | null;
  version: number;
}>;

export type DatosDeReservaDeMesa = Pick<
  ReservaDeMesa,
  "mesaId" | "inicio" | "fin" | "comensales" | "titular" | "telefono"
>;

export type ConfiguracionDeReservaDeMesa = Readonly<{
  duracionMinutos: number;
  topeDeComensales: number | null;
  /** `null`: la sucursal todavía no guardó nada. */
  version: number | null;
}>;

type Autoria = Readonly<{ por: string; en: Date }>;

export interface RepositorioDeReservasDeMesa {
  /** Deja la mesa como recurso reservable (su id es el de la mesa). `true` si la dio de alta ahora; repetirlo, aun a la vez, no duplica. */
  habilitarMesa(
    empresa: EmpresaId,
    alta: Readonly<{ mesaId: string; sucursalId: string; desde: string }> & Autoria,
  ): Promise<boolean>;
  porId(empresa: EmpresaId, id: string): Promise<ReservaDeMesa | null>;
  /** Como `porId`, tomada `FOR UPDATE`. */
  bloquear(empresa: EmpresaId, id: string): Promise<ReservaDeMesa | null>;
  /** `false` si ya hay una reserva con ese id (no escribe). */
  insertar(
    empresa: EmpresaId,
    alta: DatosDeReservaDeMesa & Readonly<{ id: string; sucursalId: string }> & Autoria,
  ): Promise<boolean>;
  /** Con la fila ya tomada `FOR UPDATE`. Devuelve cómo quedó (la base sube la versión). */
  cambiar(
    empresa: EmpresaId,
    id: string,
    cambio: Partial<DatosDeReservaDeMesa> &
      Readonly<{ estado?: EstadoDeReservaDeMesa; cuentaId?: string | null }>,
  ): Promise<ReservaDeMesa>;
  /** Las reservas SENTADAS de esa mesa que todavía ocupan y pisan ese tramo. */
  sentadasQueOcupan(
    empresa: EmpresaId,
    mesaId: string,
    inicio: Date,
    fin: Date,
  ): Promise<readonly Readonly<{ id: string; cuentaId: string }>[]>;
  /** Las de la sucursal que EMPIEZAN en ese rango, por hora. */
  deLaSucursalEntre(
    empresa: EmpresaId,
    sucursalId: string,
    desde: Date,
    hasta: Date,
  ): Promise<readonly ReservaDeMesa[]>;
  /** Las reservas que hoy tienen ocupada alguna mesa de la sucursal en ese tramo. */
  ocupacionesDeMesasEntre(
    empresa: EmpresaId,
    sucursalId: string,
    inicio: Date,
    fin: Date,
  ): Promise<
    readonly Readonly<{
      reservaId: string;
      mesaId: string;
      estado: EstadoDeReservaDeMesa;
      cuentaId: string | null;
    }>[]
  >;
  /** La primera CONFIRMADA de la mesa que no terminó a `ahora` y empieza antes de `hasta`. */
  proximaConfirmada(
    empresa: EmpresaId,
    mesaId: string,
    ahora: Date,
    hasta: Date,
  ): Promise<ReservaDeMesa | null>;
  /** `true` si la reserva tiene su tramo ocupado. */
  estaOcupando(empresa: EmpresaId, id: string): Promise<boolean>;
  anotarEstado(
    empresa: EmpresaId,
    reserva: ReservaDeMesa,
    datos: Autoria & Readonly<{ motivo: string | null }>,
  ): Promise<void>;
  /** La suma de los comensales cargados de las reservas vigentes de la sucursal que pisan ese tramo. Solo para AVISAR: no protege nada. */
  comensalesEnElTramo(
    empresa: EmpresaId,
    sucursalId: string,
    inicio: Date,
    fin: Date,
  ): Promise<number>;
  configuracion(
    empresa: EmpresaId,
    sucursalId: string,
  ): Promise<ConfiguracionDeReservaDeMesa | null>;
  /** `false` si otro la cambió (o la creó) antes: no escribe. `version` nula = no había ninguna. */
  guardarConfiguracion(
    empresa: EmpresaId,
    sucursalId: string,
    datos: Readonly<{
      duracionMinutos: number;
      topeDeComensales: number | null;
      version: number | null;
    }> &
      Autoria,
  ): Promise<boolean>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "recurso_id",
  "inicio",
  "fin",
  "comensales",
  "titular",
  "telefono",
  "estado",
  "cuenta_id",
  "version",
] as const;

type Fila = Readonly<{
  id: string;
  sucursal_id: string;
  recurso_id: string;
  inicio: Date;
  fin: Date;
  comensales: number | null;
  titular: string;
  telefono: string | null;
  estado: string;
  cuenta_id: string | null;
  version: number;
}>;

const aReserva = (f: Fila): ReservaDeMesa => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  mesaId: f.recurso_id,
  inicio: f.inicio,
  fin: f.fin,
  comensales: f.comensales,
  titular: f.titular,
  telefono: f.telefono,
  estado: f.estado as EstadoDeReservaDeMesa,
  cuentaId: f.cuenta_id,
  version: f.version,
});

export function crearRepositorioDeReservasDeMesa(
  db: Kysely<ReservasDb>,
): RepositorioDeReservasDeMesa {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("reserva_de_mesa").select(COLUMNAS).where("empresa_id", "=", empresa);
  return {
    async habilitarMesa(empresa, a) {
      // El nombre del recurso es el id de la mesa: no se muestra (se muestra el número de la mesa) y así nunca choca con otro.
      await sql`
        INSERT INTO recurso (id, empresa_id, sucursal_id, modelo, nombre, activo_desde, creado_por, dado_de_alta_en)
        VALUES (${a.mesaId}, ${empresa}, ${a.sucursalId}, 'FRANJA', ${a.mesaId}, ${a.desde}::date, ${a.por}, ${a.en})
        ON CONFLICT DO NOTHING
      `.execute(db);
      const r = await sql`
        INSERT INTO recurso_de_agenda (recurso_id, empresa_id, sucursal_id, clase, mesa_id, creado_por, dado_de_alta_en)
        VALUES (${a.mesaId}, ${empresa}, ${a.sucursalId}, 'MESA', ${a.mesaId}, ${a.por}, ${a.en})
        ON CONFLICT DO NOTHING
        RETURNING recurso_id
      `.execute(db);
      return r.rows.length > 0;
    },
    async porId(empresa, id) {
      const f = await base(empresa).where("id", "=", id).executeTakeFirst();
      return f === undefined ? null : aReserva(f);
    },
    async bloquear(empresa, id) {
      const f = await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return f === undefined ? null : aReserva(f);
    },
    async insertar(empresa, a) {
      const f = await db
        .insertInto("reserva_de_mesa")
        .values({
          id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          recurso_id: a.mesaId,
          inicio: a.inicio,
          fin: a.fin,
          comensales: a.comensales,
          titular: a.titular,
          telefono: a.telefono,
          creado_por: a.por,
          dado_de_alta_en: a.en,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning("id")
        .executeTakeFirst();
      return f !== undefined;
    },
    async cambiar(empresa, id, c) {
      const f = await db
        .updateTable("reserva_de_mesa")
        .set({
          ...(c.estado === undefined ? {} : { estado: c.estado }),
          ...(c.mesaId === undefined ? {} : { recurso_id: c.mesaId }),
          ...(c.inicio === undefined ? {} : { inicio: c.inicio }),
          ...(c.fin === undefined ? {} : { fin: c.fin }),
          ...(c.comensales === undefined ? {} : { comensales: c.comensales }),
          ...(c.titular === undefined ? {} : { titular: c.titular }),
          ...(c.telefono === undefined ? {} : { telefono: c.telefono }),
          ...(c.cuentaId === undefined ? {} : { cuenta_id: c.cuentaId }),
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returning(COLUMNAS)
        .executeTakeFirstOrThrow();
      return aReserva(f);
    },
    async sentadasQueOcupan(empresa, mesaId, inicio, fin) {
      const r = await sql<{ id: string; cuenta_id: string }>`
        SELECT r.id, r.cuenta_id FROM reserva_de_mesa r
          JOIN ocupacion_de_franja o ON o.empresa_id = r.empresa_id AND o.reserva_de_mesa_id = r.id AND o.vigente
         WHERE r.empresa_id = ${empresa} AND r.recurso_id = ${mesaId} AND r.estado = 'SENTADA'
           AND r.inicio < ${fin} AND r.fin > ${inicio}
         ORDER BY r.id
      `.execute(db);
      return r.rows.map((f) => ({ id: f.id, cuentaId: f.cuenta_id }));
    },
    async deLaSucursalEntre(empresa, sucursalId, desde, hasta) {
      const filas = await base(empresa)
        .where("sucursal_id", "=", sucursalId)
        .where("inicio", ">=", desde)
        .where("inicio", "<", hasta)
        .orderBy("inicio")
        .orderBy("id")
        .execute();
      return filas.map(aReserva);
    },
    async ocupacionesDeMesasEntre(empresa, sucursalId, inicio, fin) {
      const r = await sql<{
        id: string;
        recurso_id: string;
        estado: string;
        cuenta_id: string | null;
      }>`
        SELECT r.id, r.recurso_id, r.estado, r.cuenta_id FROM reserva_de_mesa r
          JOIN ocupacion_de_franja o ON o.empresa_id = r.empresa_id AND o.reserva_de_mesa_id = r.id AND o.vigente
         WHERE r.empresa_id = ${empresa} AND r.sucursal_id = ${sucursalId}
           AND o.tramo && tstzrange(${inicio}::timestamptz, ${fin}::timestamptz, '[)')
      `.execute(db);
      return r.rows.map((f) => ({
        reservaId: f.id,
        mesaId: f.recurso_id,
        estado: f.estado as EstadoDeReservaDeMesa,
        cuentaId: f.cuenta_id,
      }));
    },
    async proximaConfirmada(empresa, mesaId, ahora, hasta) {
      const f = await base(empresa)
        .where("recurso_id", "=", mesaId)
        .where("estado", "=", "CONFIRMADA")
        .where("fin", ">", ahora)
        .where("inicio", "<=", hasta)
        .orderBy("inicio")
        .limit(1)
        .executeTakeFirst();
      return f === undefined ? null : aReserva(f);
    },
    async estaOcupando(empresa, id) {
      const r = await sql`
        SELECT 1 FROM ocupacion_de_franja
         WHERE empresa_id = ${empresa} AND reserva_de_mesa_id = ${id} AND vigente
      `.execute(db);
      return r.rows.length > 0;
    },
    async anotarEstado(empresa, r, datos) {
      await db
        .insertInto("reserva_de_mesa_estado")
        .values({
          empresa_id: empresa,
          sucursal_id: r.sucursalId,
          reserva_de_mesa_id: r.id,
          version_de_reserva: r.version,
          estado: r.estado,
          motivo: datos.motivo,
          hecho_por: datos.por,
          hecho_en: datos.en,
        })
        .execute();
    },
    async comensalesEnElTramo(empresa, sucursalId, inicio, fin) {
      const r = await sql<{ total: number }>`
        SELECT coalesce(sum(comensales), 0)::int AS total FROM reserva_de_mesa
         WHERE empresa_id = ${empresa} AND sucursal_id = ${sucursalId} AND estado IN ('CONFIRMADA', 'SENTADA')
           AND inicio < ${fin} AND fin > ${inicio}
      `.execute(db);
      return r.rows[0]?.total ?? 0;
    },
    async configuracion(empresa, sucursalId) {
      const f = await db
        .selectFrom("configuracion_de_reserva_de_mesa")
        .select(["duracion_minutos", "tope_de_comensales", "version"])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            duracionMinutos: f.duracion_minutos,
            topeDeComensales: f.tope_de_comensales,
            version: f.version,
          };
    },
    async guardarConfiguracion(empresa, sucursalId, d) {
      const valores = {
        duracion_minutos: d.duracionMinutos,
        tope_de_comensales: d.topeDeComensales,
        actualizada_por: d.por,
        actualizada_en: d.en,
      };
      if (d.version === null) {
        const f = await db
          .insertInto("configuracion_de_reserva_de_mesa")
          .values({ empresa_id: empresa, sucursal_id: sucursalId, ...valores })
          .onConflict((oc) => oc.columns(["empresa_id", "sucursal_id"]).doNothing())
          .returning("version")
          .executeTakeFirst();
        return f !== undefined;
      }
      const f = await db
        .updateTable("configuracion_de_reserva_de_mesa")
        .set(valores)
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .where("version", "=", d.version)
        .returning("version")
        .executeTakeFirst();
      return f !== undefined;
    },
  };
}
