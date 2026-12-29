import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/**
 * Qué cargos de una cuenta están en qué factura (0301). Solo alta: nada se corrige ni se borra. Si una factura sigue valiendo lo dice la base (`factura_de_estadia_sigue_valiendo`): una sola regla.
 */
export type OrigenDelTipoFacturado = "ELEGIDO" | "VENDIDO" | "HABITACION" | "SIN_TIPO";

export type AltaDeFacturacionDeEstadia = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  estadiaId: string;
  comprobanteId: string;
  huella: string;
  hechaPor: string;
  hechaEn: Date;
  /** `origenDelTipo` es `null` en un consumo. */
  cargos: readonly Readonly<{ cargoId: string; origenDelTipo: OrigenDelTipoFacturado | null }>[];
}>;

export interface RepositorioDeFacturacionDeEstadia {
  porId(
    empresa: EmpresaId,
    id: string,
  ): Promise<Readonly<{ estadiaId: string; comprobanteId: string; huella: string }> | null>;
  /** Los cargos de esa cuenta que están en una factura que sigue valiendo. */
  cargosConFactura(empresa: EmpresaId, cuentaId: string): Promise<ReadonlySet<string>>;
  insertar(empresa: EmpresaId, alta: AltaDeFacturacionDeEstadia): Promise<void>;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeFacturacion(
  db: Kysely<ReservasDb>,
): RepositorioDeFacturacionDeEstadia {
  return {
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await db
        .selectFrom("facturacion_de_estadia")
        .select(["estadia_id", "comprobante_id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : { estadiaId: f.estadia_id, comprobanteId: f.comprobante_id, huella: f.huella };
    },
    async cargosConFactura(empresa, cuentaId) {
      const filas = await db
        .selectFrom("cargo_facturado as cf")
        .innerJoin("facturacion_de_estadia as f", (j) =>
          j.onRef("f.id", "=", "cf.facturacion_id").onRef("f.empresa_id", "=", "cf.empresa_id"),
        )
        .select("cf.cargo_id")
        .where("cf.empresa_id", "=", empresa)
        .where("cf.folio_id", "=", cuentaId)
        .where(sql<boolean>`factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)`)
        .execute();
      return new Set(filas.map((f) => f.cargo_id));
    },
    async insertar(empresa, alta) {
      const comunes = {
        empresa_id: empresa,
        sucursal_id: alta.sucursalId,
        folio_id: alta.cuentaId,
        estadia_id: alta.estadiaId,
      };
      await db
        .insertInto("facturacion_de_estadia")
        .values({
          ...comunes,
          id: alta.id,
          comprobante_id: alta.comprobanteId,
          huella: alta.huella,
          hecha_por: alta.hechaPor,
          hecha_en: alta.hechaEn,
        })
        .execute();
      // CONTRATO de 0301: en orden de `cargo_id`, uno por uno (dos facturas con cargos en común y distinto orden se trabarían entre sí).
      for (const c of [...alta.cargos].sort((a, b) => (a.cargoId < b.cargoId ? -1 : 1))) {
        await db
          .insertInto("cargo_facturado")
          .values({
            ...comunes,
            facturacion_id: alta.id,
            cargo_id: c.cargoId,
            origen_del_tipo: c.origenDelTipo,
          })
          .execute();
      }
    },
  };
}
