import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TarifasDb } from "./esquema";
import { ES_UUID, type Feriado, type RepositorioDeTarifas } from "./tipos-de-tarifas";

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

type DeFeriados = Pick<
  RepositorioDeTarifas,
  "insertarFeriado" | "bloquearFeriado" | "feriadoPorId" | "darDeBajaFeriado" | "feriadosVigentes"
>;

/** Los feriados de cada sucursal (se dan de baja una vez; uno vigente por fecha). Parte de `RepositorioDeTarifas`. */
export function crearRepositorioDeFeriados(db: Kysely<TarifasDb>): DeFeriados {
  const feriados = (empresa: EmpresaId) =>
    db.selectFrom("feriado").select(COLUMNAS_DE_FERIADO).where("empresa_id", "=", empresa);
  return {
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
