import { sql, type Kysely } from "kysely";
import type { PasoDeRedondeo } from "../../../primitivas/dinero/variacion-de-tarifa";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { UnidadDeCobro } from "../dominio/tarifas";
import type { TarifasDb } from "./esquema";
import { crearRepositorioDeConceptos } from "./repositorio-de-conceptos";
import { crearRepositorioDeFeriados } from "./repositorio-de-feriados";
import { crearRepositorioDePrecios } from "./repositorio-de-precios";
import { crearRepositorioDeVinculos } from "./repositorio-de-vinculos";
import {
  ES_UUID,
  type EstadoDeTarifa,
  type Periodo,
  type RepositorioDeTarifas,
  type Tarifa,
} from "./tipos-de-tarifas";

export type {
  Concepto,
  EstadoDeTarifa,
  Feriado,
  Periodo,
  ReglaCargada,
  RepositorioDeTarifas,
  Tarifa,
  ValorCargado,
} from "./tipos-de-tarifas";

const COLUMNAS_DE_TARIFA = [
  "id",
  "sucursal_id",
  "nombre",
  "unidad_de_cobro",
  sql<string>`trim_scale(redondeo)::text`.as("redondeo"),
  "estado",
  "version",
  "compartida_id",
] as const;
type FilaDeTarifa = {
  id: string;
  sucursal_id: string;
  nombre: string;
  unidad_de_cobro: string;
  redondeo: string;
  estado: string;
  version: number;
  compartida_id: string | null;
};
const aTarifa = (f: FilaDeTarifa): Tarifa => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  nombre: f.nombre,
  // La base solo admite los valores de las listas (CHECK); el tipo lo refleja.
  unidadDeCobro: f.unidad_de_cobro as UnidadDeCobro,
  redondeo: f.redondeo as PasoDeRedondeo,
  estado: f.estado as EstadoDeTarifa,
  version: f.version,
  compartidaId: f.compartida_id,
});

const COLUMNAS_DE_PERIODO = [
  "id",
  "tarifa_id",
  sql<string>`lower(noches)::text`.as("desde"),
  sql<string>`upper(noches)::text`.as("hasta"),
  "vigente",
] as const;
type FilaDePeriodo = {
  id: string;
  tarifa_id: string;
  desde: string;
  hasta: string;
  vigente: boolean;
};
const aPeriodo = (f: FilaDePeriodo): Periodo => ({
  id: f.id,
  tarifaId: f.tarifa_id,
  desde: f.desde,
  hasta: f.hasta,
  vigente: f.vigente,
});

export function crearRepositorioDeTarifas(db: Kysely<TarifasDb>): RepositorioDeTarifas {
  const tarifas = (empresa: EmpresaId) =>
    db.selectFrom("tarifa").select(COLUMNAS_DE_TARIFA).where("empresa_id", "=", empresa);
  const periodos = (empresa: EmpresaId) =>
    db
      .selectFrom("periodo_de_tarifa")
      .select(COLUMNAS_DE_PERIODO)
      .where("empresa_id", "=", empresa);

  return {
    ...crearRepositorioDeConceptos(db),
    ...crearRepositorioDePrecios(db),
    ...crearRepositorioDeFeriados(db),
    ...crearRepositorioDeVinculos(db),
    async insertarTarifa(empresa, alta) {
      const fila = await db
        .insertInto("tarifa")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          nombre: alta.nombre,
          unidad_de_cobro: alta.unidadDeCobro,
          redondeo: alta.redondeo,
          creada_en: alta.creadaEn,
          creada_por: alta.creadaPor,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS_DE_TARIFA)
        .executeTakeFirst();
      return fila === undefined ? undefined : aTarifa(fila);
    },
    async tarifaPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await tarifas(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aTarifa(fila);
    },
    async bloquearTarifa(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      try {
        const fila = await tarifas(empresa)
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return fila === undefined ? null : aTarifa(fila);
      } catch (error) {
        // Solo la espera agotada DE ESTA tarifa (55P03): quien la tiene es otro guardado de ella. Todo lo demás se propaga.
        if ((error as { code?: unknown }).code === "55P03") return "EN_GUARDADO";
        throw error;
      }
    },
    async cambiarTarifa(empresa, id, versionEsperada, cambio) {
      const fila = await db
        .updateTable("tarifa")
        .set(cambio)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS_DE_TARIFA)
        .executeTakeFirst();
      return fila === undefined ? null : aTarifa(fila);
    },
    async tocarTarifa(empresa, id, versionEsperada) {
      // `estado = estado`: no cambia nada; el disparador sube la versión y la hora de cambio.
      const fila = await db
        .updateTable("tarifa")
        .set({ estado: sql<string>`estado` })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returning(COLUMNAS_DE_TARIFA)
        .executeTakeFirst();
      return fila === undefined ? null : aTarifa(fila);
    },
    async listarTarifas(empresa, sucursales) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = tarifas(empresa);
      if (sucursales !== null) consulta = consulta.where("sucursal_id", "in", sucursales);
      return (
        await consulta
          .orderBy("sucursal_id")
          .orderBy(sql`lower(nombre)`)
          .orderBy("id")
          .execute()
      ).map(aTarifa);
    },

    async insertarPeriodo(empresa, alta) {
      const fila = await db
        .insertInto("periodo_de_tarifa")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          tarifa_id: alta.tarifaId,
          noches: sql<string>`daterange(${alta.desde}::date, ${alta.hasta}::date, '[)')`,
          cargado_en: alta.cargadoEn,
          cargado_por: alta.cargadoPor,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS_DE_PERIODO)
        .executeTakeFirst();
      return fila === undefined ? undefined : aPeriodo(fila);
    },
    async periodoPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await periodos(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aPeriodo(fila);
    },
    async darDeBajaPeriodo(empresa, id, baja) {
      const fila = await db
        .updateTable("periodo_de_tarifa")
        .set({ vigente: false, dado_de_baja_en: baja.en, dado_de_baja_por: baja.por })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("vigente", "=", true)
        .returning(COLUMNAS_DE_PERIODO)
        .executeTakeFirst();
      return fila === undefined ? null : aPeriodo(fila);
    },
    async periodosDe(empresa, tarifaId, soloVigentes) {
      if (!ES_UUID.test(tarifaId)) return [];
      let consulta = periodos(empresa).where("tarifa_id", "=", tarifaId);
      if (soloVigentes) consulta = consulta.where("vigente", "=", true);
      return (
        await consulta
          .orderBy(sql`lower(noches)`)
          .orderBy("id")
          .execute()
      ).map(aPeriodo);
    },
  };
}
