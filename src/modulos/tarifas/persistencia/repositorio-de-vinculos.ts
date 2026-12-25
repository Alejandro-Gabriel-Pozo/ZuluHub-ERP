import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { enTandas } from "./en-tandas";
import type { TarifasDb } from "./esquema";
import {
  ES_UUID,
  type AltaDeRegla,
  type AltaDeValor,
  type Concepto,
  type RepositorioDeTarifas,
} from "./tipos-de-tarifas";

type DeVinculos = Pick<
  RepositorioDeTarifas,
  | "miembrosDe"
  | "crearCompartida"
  | "vincular"
  | "desvincular"
  | "copiarPeriodo"
  | "copiarConceptos"
  | "copiarValores"
  | "copiarReglas"
>;

/**
 * Las tarifas compartidas (0237): quiénes van juntas, vincular y desvincular, y las copias que se hacen al vincular. Las copias van SIN id (lo pone la base, `uuidv7`): la repetición se reconoce
 * por la tarifa destino, y todo entra en una sola transacción.
 */
export function crearRepositorioDeVinculos(db: Kysely<TarifasDb>): DeVinculos {
  return {
    async miembrosDe(empresa, compartidaId) {
      if (!ES_UUID.test(compartidaId)) return [];
      return (
        await db
          .selectFrom("tarifa")
          .select("id")
          .where("empresa_id", "=", empresa)
          .where("compartida_id", "=", compartidaId)
          .orderBy("id")
          .execute()
      ).map((f) => f.id);
    },
    async crearCompartida(empresa, alta) {
      const fila = await db
        .insertInto("tarifa_compartida")
        .values({
          id: alta.id,
          empresa_id: empresa,
          creada_en: alta.creadaEn,
          creada_por: alta.creadaPor,
        })
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },
    async vincular(empresa, tarifaIds, compartidaId) {
      await db
        .updateTable("tarifa")
        .set({ compartida_id: compartidaId })
        .where("empresa_id", "=", empresa)
        .where("id", "in", tarifaIds)
        .where("compartida_id", "is", null)
        .execute();
    },
    async desvincular(empresa, tarifaIds) {
      await db
        .updateTable("tarifa")
        .set({ compartida_id: null })
        .where("empresa_id", "=", empresa)
        .where("id", "in", tarifaIds)
        .execute();
    },
    async copiarPeriodo(empresa, alta) {
      const fila = await db
        .insertInto("periodo_de_tarifa")
        .values({
          id: sql<string>`uuidv7()`,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          tarifa_id: alta.tarifaId,
          noches: sql<string>`daterange(${alta.desde}::date, ${alta.hasta}::date, '[)')`,
          cargado_en: alta.cargadoEn,
          cargado_por: alta.cargadoPor,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
    async copiarConceptos(empresa, conceptos) {
      const filas = await enTandas(conceptos, (tanda) =>
        db
          .insertInto("concepto_de_tarifa")
          .values(
            tanda.map((c: Omit<Concepto, "id" | "vigente"> & CargaDeConcepto) => ({
              id: sql<string>`uuidv7()`,
              empresa_id: empresa,
              sucursal_id: c.sucursalId,
              tarifa_id: c.tarifaId,
              producto_id: c.productoId,
              rol: c.rol,
              cobro: c.cobro,
              incluido: c.incluido,
              cargado_en: c.cargadoEn,
              cargado_por: c.cargadoPor,
            })),
          )
          .returning("id")
          .execute(),
      );
      return filas.map((f) => f.id);
    },
    async copiarValores(empresa, valores) {
      const filas = await enTandas(valores, (tanda) =>
        db
          .insertInto("valor_de_tarifa")
          .values(tanda.map((v: Omit<AltaDeValor, "id">) => filaDeValor(empresa, v)))
          .returning("id")
          .execute(),
      );
      return filas.map((f) => f.id);
    },
    async copiarReglas(empresa, reglas) {
      const filas = await enTandas(reglas, (tanda) =>
        db
          .insertInto("regla_de_tarifa")
          .values(tanda.map((r: Omit<AltaDeRegla, "id">) => filaDeRegla(empresa, r)))
          .returning("id")
          .execute(),
      );
      return filas.map((f) => f.id);
    },
  };
}

type CargaDeConcepto = Readonly<{ sucursalId: string; cargadoEn: Date; cargadoPor: string }>;

const filaDeValor = (empresa: EmpresaId, v: Omit<AltaDeValor, "id">) => ({
  empresa_id: empresa,
  sucursal_id: v.sucursalId,
  tarifa_id: v.tarifaId,
  periodo_id: v.periodoId,
  categoria_id: v.categoriaId,
  producto_id: v.productoId,
  clave_de_ocupacion: v.clave,
  adultos: v.adultos,
  armado_id: v.armadoId,
  importe: v.importe,
  cargado_por: v.cargadoPor,
});

const filaDeRegla = (empresa: EmpresaId, r: Omit<AltaDeRegla, "id">) => ({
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
  tipo_de_regla: r.tipo,
  valor: r.valor,
  cargada_por: r.cargadaPor,
});
