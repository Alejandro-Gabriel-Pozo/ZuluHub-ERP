import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/**
 * La factura T vinculada a una estadía (0302). Solo alta: quitar es un registro nuevo. Si un vínculo sigue valiendo lo dice la base (`factura_t_vigente`): una sola regla.
 */
export type MotivoDeQuitarFacturaT = "VINCULADA_POR_ERROR";

export type VinculoDeFacturaT = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  estadiaId: string;
  comprobanteCargadoId: string;
  huella: string;
  quitada: boolean;
}>;

export type AltaDeFacturaT = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  estadiaId: string;
  comprobanteCargadoId: string;
  huella: string;
  hechaPor: string;
  hechaEn: Date;
  cargoIds: readonly string[];
}>;

export interface RepositorioDeFacturaT {
  porId(empresa: EmpresaId, id: string): Promise<VinculoDeFacturaT | null>;
  insertar(empresa: EmpresaId, alta: AltaDeFacturaT): Promise<void>;
  quitar(
    empresa: EmpresaId,
    vinculo: VinculoDeFacturaT,
    dato: Readonly<{ motivo: MotivoDeQuitarFacturaT; quitadaPor: string; quitadaEn: Date }>,
  ): Promise<void>;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeFacturaT(db: Kysely<ReservasDb>): RepositorioDeFacturaT {
  return {
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await db
        .selectFrom("factura_t_de_estadia")
        .select([
          "id",
          "sucursal_id",
          "folio_id",
          "estadia_id",
          "comprobante_cargado_id",
          "huella",
          sql<boolean>`not factura_t_vigente(empresa_id, id)`.as("quitada"),
        ])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            sucursalId: f.sucursal_id,
            cuentaId: f.folio_id,
            estadiaId: f.estadia_id,
            comprobanteCargadoId: f.comprobante_cargado_id,
            huella: f.huella,
            quitada: f.quitada,
          };
    },
    async insertar(empresa, alta) {
      const comunes = {
        empresa_id: empresa,
        sucursal_id: alta.sucursalId,
        folio_id: alta.cuentaId,
        estadia_id: alta.estadiaId,
      };
      await db
        .insertInto("factura_t_de_estadia")
        .values({
          ...comunes,
          id: alta.id,
          comprobante_cargado_id: alta.comprobanteCargadoId,
          huella: alta.huella,
          hecha_por: alta.hechaPor,
          hecha_en: alta.hechaEn,
        })
        .execute();
      // CONTRATO de 0302 (el de 0301): en orden de `cargo_id`, uno por uno.
      for (const cargoId of [...alta.cargoIds].sort((a, b) => (a < b ? -1 : 1))) {
        await db
          .insertInto("noche_en_factura_t")
          .values({ ...comunes, vinculo_id: alta.id, cargo_id: cargoId })
          .execute();
      }
    },
    async quitar(empresa, vinculo, dato) {
      await db
        .insertInto("quita_de_factura_t")
        .values({
          empresa_id: empresa,
          vinculo_id: vinculo.id,
          folio_id: vinculo.cuentaId,
          estadia_id: vinculo.estadiaId,
          motivo: dato.motivo,
          quitada_por: dato.quitadaPor,
          quitada_en: dato.quitadaEn,
        })
        .execute();
    },
  };
}
