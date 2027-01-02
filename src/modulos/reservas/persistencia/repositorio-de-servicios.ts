import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { SenaDeServicio } from "../dominio/servicios-de-turno";
import type { ReservasDb } from "./esquema";

/** Servicios de turno y quién atiende cada uno (0422). */

export type ServicioDeTurno = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  duracionMinutos: number;
  /** El producto del catálogo del que salen el precio y el IVA; `null`: no se cobra por el sistema. */
  productoId: string | null;
  sena: SenaDeServicio;
  activo: boolean;
  version: number;
}>;

export type ProfesionalDeServicio = Readonly<{
  recursoId: string;
  nombre: string;
  personaId: string | null;
  inactivoDesde: string | null;
  orden: number;
  activo: boolean;
  ultimaAsignacionEn: Date;
}>;

export type DatosDeServicio = Pick<
  ServicioDeTurno,
  "nombre" | "duracionMinutos" | "productoId" | "sena" | "activo"
>;

export type Firma = Readonly<{ por: string; en: Date }>;

export interface RepositorioDeServicios {
  porId(empresa: EmpresaId, id: string): Promise<ServicioDeTurno | null>;
  /** `false` si choca con algo único (su id o su nombre): no escribe, y quien llama mira cuál fue. */
  insertar(
    empresa: EmpresaId,
    alta: Omit<ServicioDeTurno, "activo" | "version">,
    firma: Firma,
  ): Promise<boolean>;
  /** ¿Hay en la sucursal un servicio con ese nombre, sin distinguir mayúsculas? */
  existeElNombre(empresa: EmpresaId, sucursalId: string, nombre: string): Promise<boolean>;
  /** `null` si la versión ya no es esa. */
  cambiar(
    empresa: EmpresaId,
    id: string,
    version: number,
    datos: DatosDeServicio,
    firma: Firma,
  ): Promise<ServicioDeTurno | null>;
  /** Quienes tienen asignado el servicio, con sus filas tomadas `FOR UPDATE` en orden de id (dos pedidos no se cruzan). */
  profesionales(empresa: EmpresaId, servicioId: string): Promise<readonly ProfesionalDeServicio[]>;
  asignar(
    empresa: EmpresaId,
    datos: Readonly<{ sucursalId: string; servicioId: string; recursoId: string; orden: number }>,
    firma: Firma,
  ): Promise<void>;
  cambiarAsignacion(
    empresa: EmpresaId,
    servicioId: string,
    recursoId: string,
    datos: Readonly<{ orden: number; activo: boolean }>,
    firma: Firma,
  ): Promise<void>;
  /** Deja asentado que recibió un turno (el reparto de «cualquiera» sale de este dato). */
  marcarAsignacion(
    empresa: EmpresaId,
    servicioId: string,
    recursoId: string,
    firma: Firma,
  ): Promise<void>;
  /** De esos recursos, los que tienen algo vigente (y no vencido) que pisa el tramo. */
  ocupados(
    empresa: EmpresaId,
    recursos: readonly string[],
    inicio: Date,
    fin: Date,
    ahora: Date,
  ): Promise<ReadonlySet<string>>;
}

const COLUMNAS = [
  "id",
  "sucursal_id",
  "nombre",
  "duracion_minutos",
  "producto_id",
  "sena_fija",
  "sena_porcentaje",
  "activo",
  "version",
] as const;

type Fila = Readonly<{
  id: string;
  sucursal_id: string;
  nombre: string;
  duracion_minutos: number;
  producto_id: string | null;
  sena_fija: string | null;
  sena_porcentaje: number | null;
  activo: boolean;
  version: number;
}>;

const aServicio = (f: Fila): ServicioDeTurno => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  nombre: f.nombre,
  duracionMinutos: f.duracion_minutos,
  productoId: f.producto_id,
  sena:
    f.sena_fija !== null
      ? { tipo: "FIJA", importe: f.sena_fija }
      : f.sena_porcentaje !== null
        ? { tipo: "PORCENTAJE", porcentaje: f.sena_porcentaje }
        : null,
  activo: f.activo,
  version: f.version,
});

const columnasDeSena = (sena: SenaDeServicio) => ({
  sena_fija: sena?.tipo === "FIJA" ? sena.importe : null,
  sena_porcentaje: sena?.tipo === "PORCENTAJE" ? sena.porcentaje : null,
});

export function crearRepositorioDeServicios(db: Kysely<ReservasDb>): RepositorioDeServicios {
  return {
    async porId(empresa, id) {
      const f = await db
        .selectFrom("servicio_de_turno")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined ? null : aServicio(f);
    },
    async insertar(empresa, a, firma) {
      const f = await db
        .insertInto("servicio_de_turno")
        .values({
          id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          nombre: a.nombre,
          duracion_minutos: a.duracionMinutos,
          producto_id: a.productoId,
          ...columnasDeSena(a.sena),
          creado_por: firma.por,
          dado_de_alta_en: firma.en,
        })
        // Sin decir cuál: la perdedora de dos altas a la vez puede chocar primero con cualquiera de los índices únicos.
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      return f !== undefined;
    },
    async existeElNombre(empresa, sucursalId, nombre) {
      const r = await sql`
        SELECT 1 FROM servicio_de_turno
         WHERE empresa_id = ${empresa} AND sucursal_id = ${sucursalId} AND nombre COLLATE sucursal_nombre_ci = ${nombre}
      `.execute(db);
      return r.rows.length > 0;
    },
    async cambiar(empresa, id, version, datos, firma) {
      const f = await db
        .updateTable("servicio_de_turno")
        .set({
          nombre: datos.nombre,
          duracion_minutos: datos.duracionMinutos,
          producto_id: datos.productoId,
          ...columnasDeSena(datos.sena),
          activo: datos.activo,
          cambiado_por: firma.por,
          cambiado_en: firma.en,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", version)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return f === undefined ? null : aServicio(f);
    },
    async profesionales(empresa, servicioId) {
      const r = await sql<{
        recurso_id: string;
        nombre: string;
        persona_id: string | null;
        inactivo_desde: string | null;
        orden: number;
        activo: boolean;
        ultima_asignacion_en: Date;
      }>`
        SELECT p.recurso_id, r.nombre, a.persona_id, r.inactivo_desde::text AS inactivo_desde,
               p.orden, p.activo, p.ultima_asignacion_en
          FROM profesional_de_servicio p
          JOIN recurso r ON r.id = p.recurso_id AND r.empresa_id = p.empresa_id
          JOIN recurso_de_agenda a ON a.recurso_id = p.recurso_id AND a.empresa_id = p.empresa_id
         WHERE p.empresa_id = ${empresa} AND p.servicio_id = ${servicioId}
         ORDER BY p.recurso_id
           FOR UPDATE OF p
      `.execute(db);
      return r.rows.map((f) => ({
        recursoId: f.recurso_id,
        nombre: f.nombre,
        personaId: f.persona_id,
        inactivoDesde: f.inactivo_desde,
        orden: f.orden,
        activo: f.activo,
        ultimaAsignacionEn: f.ultima_asignacion_en,
      }));
    },
    async asignar(empresa, datos, firma) {
      await db
        .insertInto("profesional_de_servicio")
        .values({
          empresa_id: empresa,
          sucursal_id: datos.sucursalId,
          servicio_id: datos.servicioId,
          recurso_id: datos.recursoId,
          orden: datos.orden,
          ultima_asignacion_en: firma.en,
          creado_por: firma.por,
          dado_de_alta_en: firma.en,
        })
        // Dos iguales a la vez: la segunda no escribe (la base hace reintentar y entonces la ve).
        .onConflict((oc) => oc.doNothing())
        .execute();
    },
    async cambiarAsignacion(empresa, servicioId, recursoId, datos, firma) {
      await db
        .updateTable("profesional_de_servicio")
        .set({ ...datos, cambiado_por: firma.por, cambiado_en: firma.en })
        .where("empresa_id", "=", empresa)
        .where("servicio_id", "=", servicioId)
        .where("recurso_id", "=", recursoId)
        .execute();
    },
    async marcarAsignacion(empresa, servicioId, recursoId, firma) {
      await db
        .updateTable("profesional_de_servicio")
        .set({ ultima_asignacion_en: firma.en, cambiado_por: firma.por, cambiado_en: firma.en })
        .where("empresa_id", "=", empresa)
        .where("servicio_id", "=", servicioId)
        .where("recurso_id", "=", recursoId)
        .execute();
    },
    async ocupados(empresa, recursos, inicio, fin, ahora) {
      if (recursos.length === 0) return new Set();
      const r = await sql<{ recurso_id: string }>`
        SELECT DISTINCT recurso_id FROM ocupacion_de_franja
         WHERE empresa_id = ${empresa} AND recurso_id IN (${sql.join(recursos)}) AND vigente
           AND (vence_en IS NULL OR vence_en > ${ahora})
           AND tramo && tstzrange(${inicio}::timestamptz, ${fin}::timestamptz, '[)')
      `.execute(db);
      return new Set(r.rows.map((f) => f.recurso_id));
    },
  };
}
