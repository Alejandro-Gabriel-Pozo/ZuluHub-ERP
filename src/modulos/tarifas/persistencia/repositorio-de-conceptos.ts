import type { Kysely } from "kysely";
import type { CobroDeConcepto, RolDeConcepto } from "../dominio/cotizar";
import type { TarifasDb } from "./esquema";
import { ES_UUID, type Concepto, type RepositorioDeTarifas } from "./tipos-de-tarifas";

const COLUMNAS = ["id", "tarifa_id", "producto_id", "rol", "cobro", "incluido", "vigente"] as const;

type Fila = {
  id: string;
  tarifa_id: string;
  producto_id: string;
  rol: string;
  cobro: string;
  incluido: boolean;
  vigente: boolean;
};
const aConcepto = (f: Fila): Concepto => ({
  id: f.id,
  tarifaId: f.tarifa_id,
  productoId: f.producto_id,
  // La base solo admite los valores de las listas (CHECK); el tipo lo refleja.
  rol: f.rol as RolDeConcepto,
  cobro: f.cobro as CobroDeConcepto,
  incluido: f.incluido,
  vigente: f.vigente,
});

type DeConceptos = Pick<
  RepositorioDeTarifas,
  "insertarConcepto" | "conceptoPorId" | "conceptosVigentes" | "darDeBajaConcepto"
>;

/** Los conceptos de una tarifa (0219). Parte de `RepositorioDeTarifas`. */
export function crearRepositorioDeConceptos(db: Kysely<TarifasDb>): DeConceptos {
  return {
    async insertarConcepto(empresa, alta) {
      const fila = await db
        .insertInto("concepto_de_tarifa")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          tarifa_id: alta.tarifaId,
          producto_id: alta.productoId,
          rol: alta.rol,
          cobro: alta.cobro,
          incluido: alta.incluido,
          cargado_en: alta.cargadoEn,
          cargado_por: alta.cargadoPor,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aConcepto(fila);
    },
    async conceptoPorId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("concepto_de_tarifa")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aConcepto(fila);
    },
    async conceptosVigentes(empresa, tarifaId) {
      if (!ES_UUID.test(tarifaId)) return [];
      return (
        await db
          .selectFrom("concepto_de_tarifa")
          .select(COLUMNAS)
          .where("empresa_id", "=", empresa)
          .where("tarifa_id", "=", tarifaId)
          .where("vigente", "=", true)
          .orderBy("producto_id")
          .orderBy("cobro")
          .execute()
      ).map(aConcepto);
    },
    async darDeBajaConcepto(empresa, id, baja) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .updateTable("concepto_de_tarifa")
        .set({ vigente: false, dado_de_baja_en: baja.en, dado_de_baja_por: baja.por })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("vigente", "=", true)
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? null : aConcepto(fila);
    },
  };
}
