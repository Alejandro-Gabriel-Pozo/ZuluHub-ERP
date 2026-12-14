import { sql, type Kysely } from "kysely";
import type { PasoDeRedondeo } from "../../../primitivas/dinero/variacion-de-tarifa";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ClaveDeOcupacion, Cuando, TipoDeRegla } from "../dominio/cotizar";
import type { UnidadDeCobro } from "../dominio/tarifas";
import type { TarifasDb } from "./esquema";

export type EstadoDeTarifa = "ACTIVA" | "PAUSADA";

export type Tarifa = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  unidadDeCobro: UnidadDeCobro;
  redondeo: PasoDeRedondeo;
  estado: EstadoDeTarifa;
  version: number;
}>;

export type Periodo = Readonly<{
  id: string;
  tarifaId: string;
  /** La primera noche. */
  desde: string;
  /** El día siguiente a la última noche. */
  hasta: string;
  vigente: boolean;
}>;

/** Un valor tal como se cargó; `importe` `null` = retirado desde que se cargó. */
export type ValorCargado = Readonly<{
  id: string;
  tarifaId: string;
  periodoId: string;
  categoriaId: string;
  productoId: string;
  clave: ClaveDeOcupacion;
  adultos: number | null;
  importe: string | null;
}>;

/** Una regla tal como se cargó; `tipo` y `valor` `null` = retirada desde que se cargó. */
export type ReglaCargada = Readonly<{
  id: string;
  tarifaId: string;
  periodoId: string;
  cuando: Cuando;
  diaDeSemana: number | null;
  productoId: string;
  categoriaId: string | null;
  clave: ClaveDeOcupacion | null;
  adultos: number | null;
  tipo: TipoDeRegla | null;
  valor: string | null;
}>;

export type Feriado = Readonly<{
  id: string;
  sucursalId: string;
  fecha: string;
  nombre: string;
  vigente: boolean;
}>;

export type AltaDeTarifa = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  unidadDeCobro: UnidadDeCobro;
  redondeo: PasoDeRedondeo;
  creadaEn: Date;
  creadaPor: string;
}>;

export type AltaDePeriodo = Readonly<{
  id: string;
  sucursalId: string;
  tarifaId: string;
  desde: string;
  hasta: string;
  cargadoEn: Date;
  cargadoPor: string;
}>;

export type AltaDeValor = ValorCargado & Readonly<{ sucursalId: string; cargadoPor: string }>;
export type AltaDeRegla = ReglaCargada & Readonly<{ sucursalId: string; cargadaPor: string }>;

export type AltaDeFeriado = Readonly<{
  id: string;
  sucursalId: string;
  fecha: string;
  nombre: string;
  cargadoEn: Date;
  cargadoPor: string;
}>;

export type Baja = Readonly<{ por: string; en: Date }>;

/**
 * Las tarifas y sus partes (0183). Las altas son `INSERT ... ON CONFLICT DO NOTHING` sobre el id que manda la pantalla (la idempotencia). La base impide dos períodos vigentes que se pisan
 * (exclusión) y fija `vigente_desde` de valores y reglas; nada se borra: un período o un feriado se dan de baja UNA vez; un valor o una regla se retiran con una fila nueva. Lo vigente de un
 * valor o una regla es la fila más reciente de su combinación (el patrón de `precio_de_venta`).
 */
export interface RepositorioDeTarifas {
  insertarTarifa(empresa: EmpresaId, alta: AltaDeTarifa): Promise<Tarifa | undefined>;
  tarifaPorId(empresa: EmpresaId, id: string): Promise<Tarifa | null>;
  /** La tarifa tomada `FOR UPDATE`: toda escritura sobre ella o sus partes se serializa acá. */
  bloquearTarifa(empresa: EmpresaId, id: string): Promise<Tarifa | null>;
  /** `null` si la versión no es la esperada. */
  cambiarTarifa(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Readonly<{ nombre?: string; redondeo?: PasoDeRedondeo; estado?: EstadoDeTarifa }>,
  ): Promise<Tarifa | null>;
  /** Sube la versión sin cambiar nada (se cargó un período, un valor o una regla); `null` si la versión no es la esperada. */
  tocarTarifa(empresa: EmpresaId, id: string, versionEsperada: number): Promise<Tarifa | null>;
  listarTarifas(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
  ): Promise<readonly Tarifa[]>;

  /** `undefined` si ya había un período con ese id. Dos períodos vigentes que se pisan salen como `Superposicion`. */
  insertarPeriodo(empresa: EmpresaId, alta: AltaDePeriodo): Promise<Periodo | undefined>;
  periodoPorId(empresa: EmpresaId, id: string): Promise<Periodo | null>;
  /** `null` si ya estaba dado de baja. */
  darDeBajaPeriodo(empresa: EmpresaId, id: string, baja: Baja): Promise<Periodo | null>;
  periodosDe(
    empresa: EmpresaId,
    tarifaId: string,
    soloVigentes: boolean,
  ): Promise<readonly Periodo[]>;

  valoresPorId(empresa: EmpresaId, ids: readonly string[]): Promise<readonly ValorCargado[]>;
  /** Inserta todas o ninguna (una fila repetida o inválida aborta la transacción). */
  insertarValores(empresa: EmpresaId, altas: readonly AltaDeValor[]): Promise<void>;
  /** El valor vigente de cada combinación de los períodos vigentes de la tarifa, también los retirados (`importe` `null`). */
  valoresVigentes(empresa: EmpresaId, tarifaId: string): Promise<readonly ValorCargado[]>;

  reglaPorId(empresa: EmpresaId, id: string): Promise<ReglaCargada | null>;
  insertarRegla(empresa: EmpresaId, alta: AltaDeRegla): Promise<ReglaCargada | undefined>;
  /** La regla vigente de cada combinación de los períodos vigentes de la tarifa, también las retiradas (`tipo` `null`). */
  reglasVigentes(empresa: EmpresaId, tarifaId: string): Promise<readonly ReglaCargada[]>;

  insertarFeriado(empresa: EmpresaId, alta: AltaDeFeriado): Promise<Feriado | undefined>;
  /** El feriado tomado `FOR UPDATE`. */
  bloquearFeriado(empresa: EmpresaId, id: string): Promise<Feriado | null>;
  feriadoPorId(empresa: EmpresaId, id: string): Promise<Feriado | null>;
  /** `null` si ya estaba dado de baja. */
  darDeBajaFeriado(empresa: EmpresaId, id: string, baja: Baja): Promise<Feriado | null>;
  /** Los feriados vigentes de las sucursales dadas (`null` = todas), por fecha. */
  feriadosVigentes(
    empresa: EmpresaId,
    sucursales: readonly string[] | null,
  ): Promise<readonly Feriado[]>;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLUMNAS_DE_TARIFA = [
  "id",
  "sucursal_id",
  "nombre",
  "unidad_de_cobro",
  sql<string>`trim_scale(redondeo)::text`.as("redondeo"),
  "estado",
  "version",
] as const;
type FilaDeTarifa = {
  id: string;
  sucursal_id: string;
  nombre: string;
  unidad_de_cobro: string;
  redondeo: string;
  estado: string;
  version: number;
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

type FilaDeValor = {
  id: string;
  tarifa_id: string;
  periodo_id: string;
  categoria_id: string;
  producto_id: string;
  clave_de_ocupacion: string;
  adultos: number | null;
  importe: string | null;
};
const aValor = (f: FilaDeValor): ValorCargado => ({
  id: f.id,
  tarifaId: f.tarifa_id,
  periodoId: f.periodo_id,
  categoriaId: f.categoria_id,
  productoId: f.producto_id,
  clave: f.clave_de_ocupacion as ClaveDeOcupacion,
  adultos: f.adultos,
  importe: f.importe,
});

type FilaDeRegla = {
  id: string;
  tarifa_id: string;
  periodo_id: string;
  cuando: string;
  dia_de_semana: number | null;
  producto_id: string;
  categoria_id: string | null;
  clave_de_ocupacion: string | null;
  adultos: number | null;
  tipo_de_regla: string | null;
  valor: string | null;
};
const aRegla = (f: FilaDeRegla): ReglaCargada => ({
  id: f.id,
  tarifaId: f.tarifa_id,
  periodoId: f.periodo_id,
  cuando: f.cuando as Cuando,
  diaDeSemana: f.dia_de_semana,
  productoId: f.producto_id,
  categoriaId: f.categoria_id,
  clave: f.clave_de_ocupacion as ClaveDeOcupacion | null,
  adultos: f.adultos,
  tipo: f.tipo_de_regla as TipoDeRegla | null,
  valor: f.valor,
});

const COLUMNAS_DE_FERIADO = [
  "id",
  "sucursal_id",
  sql<string>`fecha::text`.as("fecha"),
  "nombre",
  "vigente",
] as const;
type FilaDeFeriado = {
  id: string;
  sucursal_id: string;
  fecha: string;
  nombre: string;
  vigente: boolean;
};
const aFeriado = (f: FilaDeFeriado): Feriado => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  fecha: f.fecha,
  nombre: f.nombre,
  vigente: f.vigente,
});

const COLUMNAS_DE_VALOR = [
  "valor_de_tarifa.id",
  "valor_de_tarifa.tarifa_id",
  "valor_de_tarifa.periodo_id",
  "valor_de_tarifa.categoria_id",
  "valor_de_tarifa.producto_id",
  "valor_de_tarifa.clave_de_ocupacion",
  "valor_de_tarifa.adultos",
  "valor_de_tarifa.importe",
] as const;

const COLUMNAS_PROPIAS_DE_REGLA = [
  "id",
  "tarifa_id",
  "periodo_id",
  "cuando",
  "dia_de_semana",
  "producto_id",
  "categoria_id",
  "clave_de_ocupacion",
  "adultos",
  "tipo_de_regla",
  "valor",
] as const;

const COLUMNAS_DE_REGLA = [
  "regla_de_tarifa.id",
  "regla_de_tarifa.tarifa_id",
  "regla_de_tarifa.periodo_id",
  "regla_de_tarifa.cuando",
  "regla_de_tarifa.dia_de_semana",
  "regla_de_tarifa.producto_id",
  "regla_de_tarifa.categoria_id",
  "regla_de_tarifa.clave_de_ocupacion",
  "regla_de_tarifa.adultos",
  "regla_de_tarifa.tipo_de_regla",
  "regla_de_tarifa.valor",
] as const;

export function crearRepositorioDeTarifas(db: Kysely<TarifasDb>): RepositorioDeTarifas {
  const tarifas = (empresa: EmpresaId) =>
    db.selectFrom("tarifa").select(COLUMNAS_DE_TARIFA).where("empresa_id", "=", empresa);
  const periodos = (empresa: EmpresaId) =>
    db
      .selectFrom("periodo_de_tarifa")
      .select(COLUMNAS_DE_PERIODO)
      .where("empresa_id", "=", empresa);
  const feriados = (empresa: EmpresaId) =>
    db.selectFrom("feriado").select(COLUMNAS_DE_FERIADO).where("empresa_id", "=", empresa);

  return {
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
      const fila = await tarifas(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aTarifa(fila);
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

    async valoresPorId(empresa, ids) {
      const validos = ids.filter((id) => ES_UUID.test(id));
      if (validos.length === 0) return [];
      return (
        await db
          .selectFrom("valor_de_tarifa")
          .select(COLUMNAS_DE_VALOR)
          .where("empresa_id", "=", empresa)
          .where("id", "in", validos)
          .execute()
      ).map(aValor);
    },
    async insertarValores(empresa, altas) {
      if (altas.length === 0) return;
      await db
        .insertInto("valor_de_tarifa")
        .values(
          altas.map((a) => ({
            id: a.id,
            empresa_id: empresa,
            sucursal_id: a.sucursalId,
            tarifa_id: a.tarifaId,
            periodo_id: a.periodoId,
            categoria_id: a.categoriaId,
            producto_id: a.productoId,
            clave_de_ocupacion: a.clave,
            adultos: a.adultos,
            importe: a.importe,
            cargado_por: a.cargadoPor,
          })),
        )
        .execute();
    },
    async valoresVigentes(empresa, tarifaId) {
      if (!ES_UUID.test(tarifaId)) return [];
      const filas = await db
        .selectFrom("valor_de_tarifa")
        .innerJoin("periodo_de_tarifa", (j) =>
          j
            .onRef("periodo_de_tarifa.id", "=", "valor_de_tarifa.periodo_id")
            .onRef("periodo_de_tarifa.empresa_id", "=", "valor_de_tarifa.empresa_id"),
        )
        .select(COLUMNAS_DE_VALOR)
        .distinctOn([
          "valor_de_tarifa.periodo_id",
          "valor_de_tarifa.categoria_id",
          "valor_de_tarifa.producto_id",
          "valor_de_tarifa.clave_de_ocupacion",
          "valor_de_tarifa.adultos",
        ])
        .where("valor_de_tarifa.empresa_id", "=", empresa)
        .where("valor_de_tarifa.tarifa_id", "=", tarifaId)
        .where("periodo_de_tarifa.vigente", "=", true)
        .orderBy("valor_de_tarifa.periodo_id")
        .orderBy("valor_de_tarifa.categoria_id")
        .orderBy("valor_de_tarifa.producto_id")
        .orderBy("valor_de_tarifa.clave_de_ocupacion")
        .orderBy("valor_de_tarifa.adultos")
        .orderBy("valor_de_tarifa.vigente_desde", "desc")
        .execute();
      return filas.map(aValor);
    },

    async reglaPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("regla_de_tarifa")
        .select(COLUMNAS_DE_REGLA)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aRegla(fila);
    },
    async insertarRegla(empresa, alta) {
      const fila = await db
        .insertInto("regla_de_tarifa")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          tarifa_id: alta.tarifaId,
          periodo_id: alta.periodoId,
          cuando: alta.cuando,
          dia_de_semana: alta.diaDeSemana,
          producto_id: alta.productoId,
          categoria_id: alta.categoriaId,
          clave_de_ocupacion: alta.clave,
          adultos: alta.adultos,
          tipo_de_regla: alta.tipo,
          valor: alta.valor,
          cargada_por: alta.cargadaPor,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS_PROPIAS_DE_REGLA)
        .executeTakeFirst();
      return fila === undefined ? undefined : aRegla(fila);
    },
    async reglasVigentes(empresa, tarifaId) {
      if (!ES_UUID.test(tarifaId)) return [];
      const filas = await db
        .selectFrom("regla_de_tarifa")
        .innerJoin("periodo_de_tarifa", (j) =>
          j
            .onRef("periodo_de_tarifa.id", "=", "regla_de_tarifa.periodo_id")
            .onRef("periodo_de_tarifa.empresa_id", "=", "regla_de_tarifa.empresa_id"),
        )
        .select(COLUMNAS_DE_REGLA)
        .distinctOn([
          "regla_de_tarifa.periodo_id",
          "regla_de_tarifa.cuando",
          "regla_de_tarifa.dia_de_semana",
          "regla_de_tarifa.producto_id",
          "regla_de_tarifa.categoria_id",
          "regla_de_tarifa.clave_de_ocupacion",
          "regla_de_tarifa.adultos",
        ])
        .where("regla_de_tarifa.empresa_id", "=", empresa)
        .where("regla_de_tarifa.tarifa_id", "=", tarifaId)
        .where("periodo_de_tarifa.vigente", "=", true)
        .orderBy("regla_de_tarifa.periodo_id")
        .orderBy("regla_de_tarifa.cuando")
        .orderBy("regla_de_tarifa.dia_de_semana")
        .orderBy("regla_de_tarifa.producto_id")
        .orderBy("regla_de_tarifa.categoria_id")
        .orderBy("regla_de_tarifa.clave_de_ocupacion")
        .orderBy("regla_de_tarifa.adultos")
        .orderBy("regla_de_tarifa.vigente_desde", "desc")
        .execute();
      return filas.map(aRegla);
    },

    async insertarFeriado(empresa, alta) {
      const fila = await db
        .insertInto("feriado")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          fecha: alta.fecha,
          nombre: alta.nombre,
          cargado_en: alta.cargadoEn,
          cargado_por: alta.cargadoPor,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS_DE_FERIADO)
        .executeTakeFirst();
      return fila === undefined ? undefined : aFeriado(fila);
    },
    async bloquearFeriado(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await feriados(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aFeriado(fila);
    },
    async feriadoPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await feriados(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aFeriado(fila);
    },
    async darDeBajaFeriado(empresa, id, baja) {
      const fila = await db
        .updateTable("feriado")
        .set({ vigente: false, dado_de_baja_en: baja.en, dado_de_baja_por: baja.por })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("vigente", "=", true)
        .returning(COLUMNAS_DE_FERIADO)
        .executeTakeFirst();
      return fila === undefined ? null : aFeriado(fila);
    },
    async feriadosVigentes(empresa, sucursales) {
      if (sucursales !== null && sucursales.length === 0) return [];
      let consulta = feriados(empresa).where("vigente", "=", true);
      if (sucursales !== null) consulta = consulta.where("sucursal_id", "in", sucursales);
      return (await consulta.orderBy("fecha").orderBy("sucursal_id").execute()).map(aFeriado);
    },
  };
}
