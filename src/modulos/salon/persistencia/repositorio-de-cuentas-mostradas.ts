import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { SalonDb } from "./esquema";

/** Por dónde se vio la cuenta: la pantalla de cobro, la precuenta impresa o el cobro mismo. */
export type OrigenDeLaMarca = "PANTALLA" | "IMPRESION" | "COBRO";

export type MarcaDeCuentaMostrada = Readonly<{
  cuentaId: string;
  sucursalId: SucursalId;
  origen: OrigenDeLaMarca;
  por: PersonaId;
  en: Date;
}>;

/**
 * La PRIMERA vez que una cuenta se vio, por origen (0261): solo se agrega y repetir no la pisa. Al dividir o unir, la cuenta destino la hereda con
 * quién y cuándo de la original (la base exige que exista). Siempre filtrando por la empresa.
 */
export interface RepositorioDeCuentasMostradas {
  registrar(empresa: EmpresaId, marca: MarcaDeCuentaMostrada): Promise<void>;
  heredar(empresa: EmpresaId, desde: string, hacia: string): Promise<void>;
  estaMostrada(empresa: EmpresaId, cuentaId: string): Promise<boolean>;
  /** La primera vez que la cuenta se vio por cualquier origen (las heredadas cuentan con su fecha original); `null` si nunca. */
  primeraVez(empresa: EmpresaId, cuentaId: string): Promise<Date | null>;
}

export function crearRepositorioDeCuentasMostradas(
  db: Kysely<SalonDb>,
): RepositorioDeCuentasMostradas {
  return {
    async registrar(empresa, m) {
      await db
        .insertInto("cuenta_mostrada")
        .values({
          empresa_id: empresa,
          cuenta_id: m.cuentaId,
          origen: m.origen,
          sucursal_id: m.sucursalId,
          mostrada_por: m.por,
          mostrada_en: m.en,
        })
        .onConflict((c) => c.columns(["empresa_id", "cuenta_id", "origen"]).doNothing())
        .execute();
    },
    async primeraVez(empresa, cuentaId) {
      const marca = await db
        .selectFrom("cuenta_mostrada")
        .select("mostrada_en")
        .where("empresa_id", "=", empresa)
        .where("cuenta_id", "=", cuentaId)
        .orderBy("mostrada_en")
        .limit(1)
        .executeTakeFirst();
      return marca?.mostrada_en ?? null;
    },

    async estaMostrada(empresa, cuentaId) {
      const marca = await db
        .selectFrom("cuenta_mostrada")
        .select("origen")
        .where("empresa_id", "=", empresa)
        .where("cuenta_id", "=", cuentaId)
        .limit(1)
        .executeTakeFirst();
      return marca !== undefined;
    },
    async heredar(empresa, desde, hacia) {
      await sql`
        insert into cuenta_mostrada (empresa_id, cuenta_id, origen, sucursal_id, mostrada_por, mostrada_en, heredada_de)
        select empresa_id, ${hacia}::uuid, origen, sucursal_id, mostrada_por, mostrada_en, cuenta_id
          from cuenta_mostrada
         where empresa_id = ${empresa} and cuenta_id = ${desde}::uuid
        on conflict (empresa_id, cuenta_id, origen) do nothing`.execute(db);
    },
  };
}
