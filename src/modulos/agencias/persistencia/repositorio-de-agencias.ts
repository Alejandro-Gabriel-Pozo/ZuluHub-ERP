import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { AgenciasDb } from "./esquema";

export type Agencia = Readonly<{
  id: string;
  parteId: string;
  /** Texto decimal con dos decimales. */
  porcentaje: string;
  activa: boolean;
  version: number;
}>;

export type RepositorioDeAgencias = Readonly<{
  porId(empresa: EmpresaId, id: string): Promise<Agencia | null>;
  porParte(empresa: EmpresaId, parteId: string): Promise<Agencia | null>;
  /** La agencia tomada `FOR UPDATE`. */
  bloquear(empresa: EmpresaId, id: string): Promise<Agencia | null>;
  listar(empresa: EmpresaId): Promise<readonly Agencia[]>;
  /** `false`: ya existe ese id o esa parte ya es agencia. */
  insertar(
    empresa: EmpresaId,
    alta: Readonly<{ id: string; parteId: string; porcentaje: string; por: string; en: Date }>,
  ): Promise<boolean>;
  /** `null` si la versión ya no es la esperada. */
  cambiar(
    empresa: EmpresaId,
    agencia: Agencia,
    cambio: Readonly<{ porcentaje: string; activa: boolean }>,
  ): Promise<Agencia | null>;
}>;

const COLUMNAS = ["id", "parte_id", "porcentaje", "activa", "version"] as const;

export function crearRepositorioDeAgencias(db: Kysely<AgenciasDb>): RepositorioDeAgencias {
  const base = (empresa: EmpresaId) =>
    db.selectFrom("agencia").select(COLUMNAS).where("empresa_id", "=", empresa);
  type Fila = Awaited<ReturnType<ReturnType<typeof base>["execute"]>>[number];
  const leer = (f: Fila): Agencia => ({
    id: f.id,
    parteId: f.parte_id,
    porcentaje: f.porcentaje,
    activa: f.activa,
    version: f.version,
  });
  const uno = (f: Fila | undefined) => (f === undefined ? null : leer(f));
  const porId = async (empresa: EmpresaId, id: string) =>
    uno(await base(empresa).where("id", "=", id).executeTakeFirst());

  return {
    porId,
    async porParte(empresa, parteId) {
      return uno(await base(empresa).where("parte_id", "=", parteId).executeTakeFirst());
    },
    async bloquear(empresa, id) {
      return uno(await base(empresa).where("id", "=", id).forUpdate().executeTakeFirst());
    },
    async listar(empresa) {
      return (await base(empresa).orderBy("id").execute()).map(leer);
    },
    async insertar(empresa, a) {
      const r = await db
        .insertInto("agencia")
        .values({
          id: a.id,
          empresa_id: empresa,
          parte_id: a.parteId,
          porcentaje: a.porcentaje,
          creada_por: a.por,
          dada_de_alta_en: a.en,
        })
        .onConflict((c) => c.doNothing())
        .executeTakeFirst();
      return r.numInsertedOrUpdatedRows === 1n;
    },
    async cambiar(empresa, agencia, cambio) {
      const r = await db
        .updateTable("agencia")
        .set({ ...cambio, version: agencia.version + 1 })
        .where("empresa_id", "=", empresa)
        .where("id", "=", agencia.id)
        .where("version", "=", agencia.version)
        .executeTakeFirst();
      return r.numUpdatedRows === 1n ? porId(empresa, agencia.id) : null;
    },
  };
}
