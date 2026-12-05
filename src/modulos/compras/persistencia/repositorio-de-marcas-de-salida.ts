import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * La marca «Esa salida ya tiene factura» (0135; Compras GS-MARCA): el acto de marcar una salida de Caja contra un gasto, su anulación (un registro espejo: nada se borra) y la marca VIGENTE de cada salida.
 * `salida_de_dinero_con_gasto` es de solo inserción; `salida_marcada` la escribe SOLO el disparador de la base (la aplicación solo la lee): «una marca vigente por salida» lo impone su clave primaria. Todo lo que se
 * lee filtra por la empresa del contexto.
 */

export type MarcaGuardada = Readonly<{
  id: string;
  acto: "MARCA" | "ANULACION";
  salidaId: string;
  comprobanteId: string;
  /** La marca que anula (solo en una `ANULACION`). */
  anulaA: string | null;
  motivo: string;
  huella: string;
  registradoPor: string;
  registradoEn: Date;
}>;

export type MarcaNueva = Readonly<{
  acto: "MARCA" | "ANULACION";
  salidaId: string;
  comprobanteId: string;
  anulaA: string | null;
  motivo: string;
  clave: string;
  huella: string;
  por: string;
}>;

export interface RepositorioDeMarcasDeSalida {
  /** Guarda la marca o su anulación y devuelve su id. La base mantiene la derivada y rechaza una segunda marca vigente de la misma salida (`salida_marcada_pkey`) y una segunda anulación (`..._anula_a_uk`). */
  insertar(empresa: EmpresaId, marca: MarcaNueva): Promise<string>;
  /** El acto que guardó esa clave de idempotencia en esta empresa, si hay (la repetición se decide por su huella). */
  porClave(empresa: EmpresaId, clave: string): Promise<MarcaGuardada | null>;
  /** El acto por su id (una marca o una anulación); `null` si no existe o es de otra empresa. */
  porId(empresa: EmpresaId, id: string): Promise<MarcaGuardada | null>;
  /** La marca VIGENTE de la salida (la derivada), si hay. */
  vigenteDeLaSalida(empresa: EmpresaId, salidaId: string): Promise<MarcaGuardada | null>;
  /** El id de la anulación de esa marca, si ya se anuló. */
  anulacionDe(empresa: EmpresaId, marcaId: string): Promise<string | null>;
  /** De esas salidas, las que tienen una marca vigente (sin repetir). Vacío si no se pasa ninguna. */
  salidasMarcadas(empresa: EmpresaId, salidaIds: readonly string[]): Promise<readonly string[]>;
  /**
   * De esas salidas, las que tienen una marca VIGENTE de un gasto NO anulado, con ese gasto (GS-4, informe de gasto): una salida cuyo gasto se anuló no figura (vuelve al informe). Una sola sentencia por tanda, así la marca
   * y el estado del gasto salen del mismo instante.
   */
  cubiertasPorUnGastoVivo(
    empresa: EmpresaId,
    salidaIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
  /** Las marcas VIGENTES contra ese gasto, de la más antigua a la más nueva. */
  vigentesDelGasto(empresa: EmpresaId, comprobanteId: string): Promise<readonly MarcaGuardada[]>;
}

const TAMANO_DE_TANDA_DE_SALIDAS = 5000;

const COLUMNAS = [
  "m.id as id",
  "m.acto as acto",
  "m.salida_id as salida_id",
  "m.comprobante_id as comprobante_id",
  "m.anula_a as anula_a",
  "m.motivo as motivo",
  "m.huella as huella",
  "m.registrado_por as registrado_por",
  "m.registrado_en as registrado_en",
] as const;

type Fila = {
  id: string;
  acto: "MARCA" | "ANULACION";
  salida_id: string;
  comprobante_id: string;
  anula_a: string | null;
  motivo: string;
  huella: string;
  registrado_por: string;
  registrado_en: Date;
};

const aMarca = (f: Fila): MarcaGuardada => ({
  id: f.id,
  acto: f.acto,
  salidaId: f.salida_id,
  comprobanteId: f.comprobante_id,
  anulaA: f.anula_a,
  motivo: f.motivo,
  huella: f.huella,
  registradoPor: f.registrado_por,
  registradoEn: f.registrado_en,
});

export function crearRepositorioDeMarcasDeSalida(
  db: Kysely<ComprasDb>,
): RepositorioDeMarcasDeSalida {
  const base = () => db.selectFrom("salida_de_dinero_con_gasto as m").select(COLUMNAS);
  return {
    async insertar(empresa, marca) {
      const fila = await db
        .insertInto("salida_de_dinero_con_gasto")
        .values({
          empresa_id: empresa,
          salida_id: marca.salidaId,
          comprobante_id: marca.comprobanteId,
          acto: marca.acto,
          anula_a: marca.anulaA,
          motivo: marca.motivo,
          clave_idempotencia: marca.clave,
          huella: marca.huella,
          registrado_por: marca.por,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
    async porClave(empresa, clave) {
      const fila = await base()
        .where("m.empresa_id", "=", empresa)
        .where("m.clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aMarca(fila);
    },
    async porId(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await base()
        .where("m.empresa_id", "=", empresa)
        .where("m.id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aMarca(fila);
    },
    async vigenteDeLaSalida(empresa, salidaId) {
      if (!esUuid(salidaId)) return null;
      const fila = await base()
        .innerJoin("salida_marcada as v", (unir) =>
          unir.onRef("v.marca_id", "=", "m.id").onRef("v.empresa_id", "=", "m.empresa_id"),
        )
        .where("v.empresa_id", "=", empresa)
        .where("v.vigente", "=", true)
        .where("v.salida_id", "=", salidaId)
        .executeTakeFirst();
      return fila === undefined ? null : aMarca(fila);
    },
    async anulacionDe(empresa, marcaId) {
      if (!esUuid(marcaId)) return null;
      const fila = await db
        .selectFrom("salida_de_dinero_con_gasto as m")
        .select("m.id")
        .where("m.empresa_id", "=", empresa)
        .where("m.anula_a", "=", marcaId)
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async salidasMarcadas(empresa, salidaIds) {
      const ids = salidaIds.filter(esUuid);
      if (ids.length === 0) return [];
      const filas = await db
        .selectFrom("salida_marcada as v")
        .select("v.salida_id")
        .where("v.empresa_id", "=", empresa)
        .where("v.vigente", "=", true)
        .where("v.salida_id", "in", ids)
        .execute();
      return filas.map((f) => f.salida_id);
    },
    async cubiertasPorUnGastoVivo(empresa, salidaIds) {
      const cubiertas = new Map<string, string>();
      const ids = salidaIds.filter(esUuid);
      for (let i = 0; i < ids.length; i += TAMANO_DE_TANDA_DE_SALIDAS) {
        const filas = await db
          .selectFrom("salida_marcada as v")
          .innerJoin("salida_de_dinero_con_gasto as m", (unir) =>
            unir.onRef("m.id", "=", "v.marca_id").onRef("m.empresa_id", "=", "v.empresa_id"),
          )
          .innerJoin("comprobante_de_proveedor as c", (unir) =>
            unir.onRef("c.id", "=", "m.comprobante_id").onRef("c.empresa_id", "=", "m.empresa_id"),
          )
          .select(["v.salida_id as salida_id", "m.comprobante_id as comprobante_id"])
          .where("v.empresa_id", "=", empresa)
          .where("v.vigente", "=", true)
          .where("c.estado", "<>", "ANULADO")
          .where("v.salida_id", "in", ids.slice(i, i + TAMANO_DE_TANDA_DE_SALIDAS))
          .execute();
        for (const f of filas) cubiertas.set(f.salida_id, f.comprobante_id);
      }
      return cubiertas;
    },
    async vigentesDelGasto(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return [];
      const filas = await base()
        .innerJoin("salida_marcada as v", (unir) =>
          unir.onRef("v.marca_id", "=", "m.id").onRef("v.empresa_id", "=", "m.empresa_id"),
        )
        .where("m.empresa_id", "=", empresa)
        .where("v.vigente", "=", true)
        .where("m.comprobante_id", "=", comprobanteId)
        .orderBy("m.registrado_en")
        .orderBy("m.id")
        .execute();
      return filas.map(aMarca);
    },
  };
}
