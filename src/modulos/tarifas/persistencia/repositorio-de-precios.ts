import type { Kysely } from "kysely";
import type { ClaveDeOcupacion, Cuando, TipoDeRegla } from "../dominio/cotizar";
import type { TarifasDb } from "./esquema";
import { enTandas } from "./en-tandas";
import {
  ES_UUID,
  type ReglaCargada,
  type RepositorioDeTarifas,
  type ValorCargado,
} from "./tipos-de-tarifas";

type FilaDeValor = {
  id: string;
  tarifa_id: string;
  periodo_id: string;
  categoria_id: string;
  producto_id: string;
  clave_de_ocupacion: string;
  adultos: number | null;
  armado_id: string | null;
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
  armadoId: f.armado_id,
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
  armado_id: string | null;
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
  armadoId: f.armado_id,
  tipo: f.tipo_de_regla as TipoDeRegla | null,
  valor: f.valor,
});

const COLUMNAS_DE_VALOR = [
  "valor_de_tarifa.id",
  "valor_de_tarifa.tarifa_id",
  "valor_de_tarifa.periodo_id",
  "valor_de_tarifa.categoria_id",
  "valor_de_tarifa.producto_id",
  "valor_de_tarifa.clave_de_ocupacion",
  "valor_de_tarifa.adultos",
  "valor_de_tarifa.armado_id",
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
  "armado_id",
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
  "regla_de_tarifa.armado_id",
  "regla_de_tarifa.tipo_de_regla",
  "regla_de_tarifa.valor",
] as const;

type DePrecios = Pick<
  RepositorioDeTarifas,
  | "valoresPorId"
  | "insertarValores"
  | "valoresVigentes"
  | "reglaPorId"
  | "insertarRegla"
  | "reglasVigentes"
  | "retirarValores"
  | "retirarReglas"
>;

/** Los valores y las reglas de una tarifa (solo inserción; rige la fila más reciente de cada combinación). Parte de `RepositorioDeTarifas`. */
export function crearRepositorioDePrecios(db: Kysely<TarifasDb>): DePrecios {
  return {
    async retirarValores(empresa, retiros) {
      await enTandas(retiros, async (tanda) => {
        await db
          .insertInto("valor_de_tarifa")
          .values(
            tanda.map((r) => ({
              empresa_id: empresa,
              sucursal_id: r.sucursalId,
              tarifa_id: r.tarifaId,
              periodo_id: r.periodoId,
              categoria_id: r.categoriaId,
              producto_id: r.productoId,
              clave_de_ocupacion: r.clave,
              adultos: r.adultos,
              armado_id: r.armadoId,
              importe: null,
              cargado_por: r.cargadoPor,
            })),
          )
          .execute();
        return [];
      });
    },
    async retirarReglas(empresa, retiros) {
      await enTandas(retiros, async (tanda) => {
        await db
          .insertInto("regla_de_tarifa")
          .values(
            tanda.map((r) => ({
              empresa_id: empresa,
              sucursal_id: r.sucursalId,
              tarifa_id: r.tarifaId,
              periodo_id: r.periodoId,
              cuando: r.cuando,
              dia_de_semana: r.diaDeSemana,
              producto_id: r.productoId,
              categoria_id: r.categoriaId,
              clave_de_ocupacion: r.clave,
              adultos: r.adultos,
              armado_id: r.armadoId,
              tipo_de_regla: null,
              valor: null,
              cargada_por: r.cargadaPor,
            })),
          )
          .execute();
        return [];
      });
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
      await enTandas(altas, async (tanda) => {
        await db
          .insertInto("valor_de_tarifa")
          .values(
            tanda.map((a) => ({
              id: a.id,
              empresa_id: empresa,
              sucursal_id: a.sucursalId,
              tarifa_id: a.tarifaId,
              periodo_id: a.periodoId,
              categoria_id: a.categoriaId,
              producto_id: a.productoId,
              clave_de_ocupacion: a.clave,
              adultos: a.adultos,
              armado_id: a.armadoId,
              importe: a.importe,
              cargado_por: a.cargadoPor,
            })),
          )
          .execute();
        return [];
      });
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
          "valor_de_tarifa.armado_id",
        ])
        .where("valor_de_tarifa.empresa_id", "=", empresa)
        .where("valor_de_tarifa.tarifa_id", "=", tarifaId)
        .where("periodo_de_tarifa.vigente", "=", true)
        .orderBy("valor_de_tarifa.periodo_id")
        .orderBy("valor_de_tarifa.categoria_id")
        .orderBy("valor_de_tarifa.producto_id")
        .orderBy("valor_de_tarifa.clave_de_ocupacion")
        .orderBy("valor_de_tarifa.adultos")
        .orderBy("valor_de_tarifa.armado_id")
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
          armado_id: alta.armadoId,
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
          "regla_de_tarifa.armado_id",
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
        .orderBy("regla_de_tarifa.armado_id")
        .orderBy("regla_de_tarifa.vigente_desde", "desc")
        .execute();
      return filas.map(aRegla);
    },
  };
}
