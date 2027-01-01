import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/**
 * Qué cargos de una cuenta están en qué facturación y cuánta seña descontó cada una (0301 y 0303). Solo alta: nada se corrige ni se borra. Si una facturación sigue valiendo lo dice la base
 * (`facturacion_de_estadia_sigue_valiendo`): una sola regla.
 */
export type OrigenDelTipoFacturado = "ELEGIDO" | "VENDIDO" | "HABITACION" | "SIN_TIPO";

export type AltaDeFacturacionDeEstadia = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  estadiaId: string;
  /** `null`: las señas facturadas cubren todo y no hay factura. */
  comprobanteId: string | null;
  huella: string;
  hechaPor: string;
  hechaEn: Date;
  /** `origenDelTipo` es `null` en un consumo. */
  cargos: readonly Readonly<{ cargoId: string; origenDelTipo: OrigenDelTipoFacturado | null }>[];
  /** Cuánto de cada seña se descontó, por renglón del comprobante (0 si no hay comprobante). */
  descuentos: readonly Readonly<{ cobroId: string; posicion: number; importe: string }>[];
}>;

export interface RepositorioDeFacturacionDeEstadia {
  porId(
    empresa: EmpresaId,
    id: string,
  ): Promise<Readonly<{ estadiaId: string; comprobanteId: string | null; huella: string }> | null>;
  /** La reserva de la estadía que se facturó con ese comprobante; `null` si no es la factura de una estadía. */
  reservaDeLaFactura(
    empresa: EmpresaId,
    comprobanteId: string,
  ): Promise<Readonly<{ reservaId: string; sucursalId: string }> | null>;
  /** Los cargos de esa cuenta que están en una facturación que sigue valiendo. */
  cargosConFactura(empresa: EmpresaId, cuentaId: string): Promise<ReadonlySet<string>>;
  /** Los comprobantes de las facturaciones de la estadía que siguen valiendo. */
  comprobantesVigentes(empresa: EmpresaId, estadiaId: string): Promise<readonly string[]>;
  /** `comprobantesVigentes` de varias estadías en una lectura, por estadía. */
  comprobantesVigentesDe(
    empresa: EmpresaId,
    estadiaIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly string[]>>;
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
    async reservaDeLaFactura(empresa, comprobanteId) {
      const f = await db
        .selectFrom("facturacion_de_estadia as f")
        .innerJoin("estadia as e", (j) =>
          j.onRef("e.id", "=", "f.estadia_id").onRef("e.empresa_id", "=", "f.empresa_id"),
        )
        .select(["e.reserva_id as reserva_id", "e.sucursal_id as sucursal_id"])
        .where("f.empresa_id", "=", empresa)
        .where("f.comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return f === undefined || f.reserva_id === null
        ? null
        : { reservaId: f.reserva_id, sucursalId: f.sucursal_id };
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
        .where(sql<boolean>`facturacion_de_estadia_sigue_valiendo(f.empresa_id, f.id)`)
        .execute();
      return new Set(filas.map((f) => f.cargo_id));
    },
    async comprobantesVigentesDe(empresa, estadiaIds) {
      const validos = estadiaIds.filter((id) => ES_UUID.test(id));
      const porEstadia = new Map<string, string[]>();
      if (validos.length === 0) return porEstadia;
      const filas = await db
        .selectFrom("facturacion_de_estadia as f")
        .select(["f.estadia_id", "f.comprobante_id"])
        .where("f.empresa_id", "=", empresa)
        .where("f.estadia_id", "in", validos)
        .where("f.comprobante_id", "is not", null)
        .where(sql<boolean>`facturacion_de_estadia_sigue_valiendo(f.empresa_id, f.id)`)
        .execute();
      for (const f of filas) {
        if (f.comprobante_id === null) continue;
        porEstadia.set(f.estadia_id, [...(porEstadia.get(f.estadia_id) ?? []), f.comprobante_id]);
      }
      return porEstadia;
    },
    async comprobantesVigentes(empresa, estadiaId) {
      if (!ES_UUID.test(estadiaId)) return [];
      const filas = await db
        .selectFrom("facturacion_de_estadia as f")
        .select("f.comprobante_id")
        .where("f.empresa_id", "=", empresa)
        .where("f.estadia_id", "=", estadiaId)
        .where("f.comprobante_id", "is not", null)
        .where(sql<boolean>`facturacion_de_estadia_sigue_valiendo(f.empresa_id, f.id)`)
        .execute();
      return filas.flatMap((f) => (f.comprobante_id === null ? [] : [f.comprobante_id]));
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
      // En orden de cobro y renglón, como los cargos.
      for (const d of [...alta.descuentos].sort((a, b) =>
        a.cobroId === b.cobroId ? a.posicion - b.posicion : a.cobroId < b.cobroId ? -1 : 1,
      )) {
        await db
          .insertInto("sena_descontada")
          .values({
            empresa_id: empresa,
            facturacion_id: alta.id,
            folio_id: alta.cuentaId,
            estadia_id: alta.estadiaId,
            cobro_id: d.cobroId,
            posicion: d.posicion,
            importe: d.importe,
          })
          .execute();
      }
    },
  };
}
