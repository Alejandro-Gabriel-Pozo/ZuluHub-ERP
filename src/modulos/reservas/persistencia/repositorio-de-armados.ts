import { sql, type Kysely } from "kysely";
import type { ReservasDb } from "./esquema";
import type {
  Armado,
  ArmadoDeLaHabitacion,
  Cama,
  CamaDelArmado,
  RepositorioDeArmados,
} from "./tipos-de-armados";

export type {
  AltaDeArmado,
  AltaDeCama,
  Armado,
  ArmadoDeLaHabitacion,
  Cama,
  CamaDelArmado,
  RepositorioDeArmados,
} from "./tipos-de-armados";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const aArmado = (f: {
  id: string;
  nombre: string;
  plazas: number;
  orden: number;
  activo: boolean;
  version: number;
}): Armado => ({
  id: f.id,
  nombre: f.nombre,
  plazas: f.plazas,
  orden: f.orden,
  activo: f.activo,
  version: f.version,
});
const aCama = (f: {
  id: string;
  nombre: string;
  descripcion: string;
  orden: number;
  activa: boolean;
  version: number;
}): Cama => ({
  id: f.id,
  nombre: f.nombre,
  descripcion: f.descripcion,
  orden: f.orden,
  activa: f.activa,
  version: f.version,
});
const aCamaDelArmado = (f: {
  id: string;
  armado_id: string;
  cama_id: string;
  orden: number;
  activa: boolean;
  version: number;
}): CamaDelArmado => ({
  id: f.id,
  armadoId: f.armado_id,
  camaId: f.cama_id,
  orden: f.orden,
  activa: f.activa,
  version: f.version,
});
const aAdmision = (f: {
  id: string;
  sucursal_id: string;
  recurso_id: string;
  armado_id: string;
  activa: boolean;
  version: number;
}): ArmadoDeLaHabitacion => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  habitacionId: f.recurso_id,
  armadoId: f.armado_id,
  activa: f.activa,
  version: f.version,
});

const COLUMNAS_DE_ARMADO = ["id", "nombre", "plazas", "orden", "activo", "version"] as const;
const COLUMNAS_DE_CAMA = ["id", "nombre", "descripcion", "orden", "activa", "version"] as const;
const COLUMNAS_DE_CAMA_DEL_ARMADO = [
  "id",
  "armado_id",
  "cama_id",
  "orden",
  "activa",
  "version",
] as const;
const COLUMNAS_DE_ADMISION = [
  "id",
  "sucursal_id",
  "recurso_id",
  "armado_id",
  "activa",
  "version",
] as const;

export function crearRepositorioDeArmados(db: Kysely<ReservasDb>): RepositorioDeArmados {
  return {
    async insertarArmado(empresa, a) {
      const fila = await db
        .insertInto("armado")
        .values({
          id: a.id,
          empresa_id: empresa,
          nombre: a.nombre,
          plazas: a.plazas,
          orden: a.orden,
          creado_por: a.creadoPor,
          dado_de_alta_en: a.dadoDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_ARMADO)
        .executeTakeFirst();
      return fila === undefined ? undefined : aArmado(fila);
    },
    async armadoPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("armado")
        .select(COLUMNAS_DE_ARMADO)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aArmado(fila);
    },
    async bloquearArmado(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("armado")
        .select(COLUMNAS_DE_ARMADO)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aArmado(fila);
    },
    async cambiarArmado(empresa, id, versionEsperada, cambio) {
      const fila = await db
        .updateTable("armado")
        .set({
          ...(cambio.nombre === undefined ? {} : { nombre: cambio.nombre }),
          ...(cambio.orden === undefined ? {} : { orden: cambio.orden }),
          ...(cambio.activo === undefined ? {} : { activo: cambio.activo }),
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS_DE_ARMADO)
        .executeTakeFirst();
      return fila === undefined ? null : aArmado(fila);
    },
    async listarArmados(empresa, incluirInactivos) {
      let consulta = db
        .selectFrom("armado")
        .select(COLUMNAS_DE_ARMADO)
        .where("empresa_id", "=", empresa);
      if (!incluirInactivos) consulta = consulta.where("activo", "=", true);
      return (
        await consulta
          .orderBy("orden")
          .orderBy(sql`lower(nombre)`)
          .orderBy("id")
          .execute()
      ).map(aArmado);
    },

    async insertarCama(empresa, a) {
      const fila = await db
        .insertInto("cama")
        .values({
          id: a.id,
          empresa_id: empresa,
          nombre: a.nombre,
          descripcion: a.descripcion,
          orden: a.orden,
          creada_por: a.creadaPor,
          dada_de_alta_en: a.dadaDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_CAMA)
        .executeTakeFirst();
      return fila === undefined ? undefined : aCama(fila);
    },
    async camaPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("cama")
        .select(COLUMNAS_DE_CAMA)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aCama(fila);
    },
    async bloquearCama(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("cama")
        .select(COLUMNAS_DE_CAMA)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aCama(fila);
    },
    async cambiarCama(empresa, id, versionEsperada, cambio) {
      const fila = await db
        .updateTable("cama")
        .set({
          ...(cambio.nombre === undefined ? {} : { nombre: cambio.nombre }),
          ...(cambio.descripcion === undefined ? {} : { descripcion: cambio.descripcion }),
          ...(cambio.orden === undefined ? {} : { orden: cambio.orden }),
          ...(cambio.activa === undefined ? {} : { activa: cambio.activa }),
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS_DE_CAMA)
        .executeTakeFirst();
      return fila === undefined ? null : aCama(fila);
    },
    async listarCamas(empresa, incluirInactivas) {
      let consulta = db
        .selectFrom("cama")
        .select(COLUMNAS_DE_CAMA)
        .where("empresa_id", "=", empresa);
      if (!incluirInactivas) consulta = consulta.where("activa", "=", true);
      return (
        await consulta
          .orderBy("orden")
          .orderBy(sql`lower(nombre)`)
          .orderBy("id")
          .execute()
      ).map(aCama);
    },

    async camasDeLosArmados(empresa) {
      return (
        await db
          .selectFrom("armado_cama")
          .select(COLUMNAS_DE_CAMA_DEL_ARMADO)
          .where("empresa_id", "=", empresa)
          .orderBy("armado_id")
          .orderBy("orden")
          .orderBy("id")
          .execute()
      ).map(aCamaDelArmado);
    },
    async camaDelArmado(empresa, armadoId, camaId) {
      if (!ES_UUID.test(armadoId) || !ES_UUID.test(camaId)) return null;
      const fila = await db
        .selectFrom("armado_cama")
        .select(COLUMNAS_DE_CAMA_DEL_ARMADO)
        .where("empresa_id", "=", empresa)
        .where("armado_id", "=", armadoId)
        .where("cama_id", "=", camaId)
        .executeTakeFirst();
      return fila === undefined ? null : aCamaDelArmado(fila);
    },
    async insertarCamaDelArmado(empresa, a) {
      const fila = await db
        .insertInto("armado_cama")
        .values({
          empresa_id: empresa,
          armado_id: a.armadoId,
          cama_id: a.camaId,
          orden: a.orden,
          creada_por: a.creadaPor,
          dada_de_alta_en: a.dadaDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_CAMA_DEL_ARMADO)
        .executeTakeFirst();
      return fila === undefined ? undefined : aCamaDelArmado(fila);
    },
    async cambiarCamaDelArmado(empresa, armadoId, camaId, activa) {
      const fila = await db
        .updateTable("armado_cama")
        .set({ activa })
        .where("empresa_id", "=", empresa)
        .where("armado_id", "=", armadoId)
        .where("cama_id", "=", camaId)
        .returning(COLUMNAS_DE_CAMA_DEL_ARMADO)
        .executeTakeFirst();
      return fila === undefined ? null : aCamaDelArmado(fila);
    },

    async armadosDeLasHabitaciones(empresa, sucursales) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("habitacion_armado")
        .select(COLUMNAS_DE_ADMISION)
        .where("empresa_id", "=", empresa);
      if (sucursales !== null) consulta = consulta.where("sucursal_id", "in", sucursales);
      return (await consulta.orderBy("recurso_id").orderBy("armado_id").execute()).map(aAdmision);
    },
    async bloquearArmadoDeLaHabitacion(empresa, habitacionId, armadoId) {
      if (!ES_UUID.test(habitacionId) || !ES_UUID.test(armadoId)) return null;
      const fila = await db
        .selectFrom("habitacion_armado")
        .select(COLUMNAS_DE_ADMISION)
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", habitacionId)
        .where("armado_id", "=", armadoId)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aAdmision(fila);
    },
    async insertarArmadoDeLaHabitacion(empresa, a) {
      const fila = await db
        .insertInto("habitacion_armado")
        .values({
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          recurso_id: a.habitacionId,
          armado_id: a.armadoId,
          creada_por: a.creadaPor,
          dada_de_alta_en: a.dadaDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS_DE_ADMISION)
        .executeTakeFirst();
      return fila === undefined ? undefined : aAdmision(fila);
    },
    async cambiarArmadoDeLaHabitacion(empresa, habitacionId, armadoId, activa) {
      const fila = await db
        .updateTable("habitacion_armado")
        .set({ activa })
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", habitacionId)
        .where("armado_id", "=", armadoId)
        .returning(COLUMNAS_DE_ADMISION)
        .executeTakeFirst();
      return fila === undefined ? null : aAdmision(fila);
    },
    async estadiasAbiertasConElArmado(empresa, habitacionId, armadoId) {
      const fila = await db
        .selectFrom("estadia as e")
        .select(sql<string>`count(distinct e.id)`.as("n"))
        .innerJoin("ocupacion_de_agenda as o", (join) =>
          join.onRef("o.estadia_id", "=", "e.id").onRef("o.empresa_id", "=", "e.empresa_id"),
        )
        .where("e.empresa_id", "=", empresa)
        .where("e.armado_id", "=", armadoId)
        .where("e.estado", "in", ["CONFIRMADA", "EN_CASA"])
        .where("o.recurso_id", "=", habitacionId)
        .where("o.vigente", "=", true)
        .executeTakeFirst();
      return Number(fila?.n ?? 0);
    },
  };
}
