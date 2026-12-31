import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/** La factura de lo retenido de una seña (0323). Solo alta. */
export type RetencionDeLaEstadia = Readonly<{
  resolucionId: string;
  cobroId: string;
  /** Lo retenido (texto decimal en pesos). */
  importe: string;
  retenidaEn: Date;
  /** La factura de esta retención que sigue valiendo, o `null`. */
  comprobanteId: string | null;
  /** La seña entera ya tiene factura: de lo retenido no se emite nada más. */
  senaFacturada: boolean;
}>;

export type AltaDeFacturaDeRetencion = Readonly<{
  id: string;
  sucursalId: string;
  estadiaId: string;
  cobroId: string;
  resolucionId: string;
  comprobanteId: string;
  alicuota: string | null;
  huella: string;
  hechaPor: string;
  hechaEn: Date;
}>;

export interface RepositorioDeFacturasDeRetencion {
  porId(
    empresa: EmpresaId,
    id: string,
  ): Promise<Readonly<{ resolucionId: string; comprobanteId: string; huella: string }> | null>;
  /** Las retenciones VIGENTES (sin anular) de la estadía, de la más vieja a la más nueva. */
  deLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly RetencionDeLaEstadia[]>;
  insertar(empresa: EmpresaId, alta: AltaDeFacturaDeRetencion): Promise<void>;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeFacturasDeRetencion(
  db: Kysely<ReservasDb>,
): RepositorioDeFacturasDeRetencion {
  return {
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await db
        .selectFrom("factura_de_retencion")
        .select(["resolucion_id", "comprobante_id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : { resolucionId: f.resolucion_id, comprobanteId: f.comprobante_id, huella: f.huella };
    },
    async deLaEstadia(empresa, estadiaId) {
      const { rows } = await sql<{
        id: string;
        cobro_id: string;
        importe: string;
        resuelto_en: Date;
        comprobante_id: string | null;
        sena_facturada: boolean;
      }>`
        select r.id, r.cobro_id, r.importe::text as importe, r.resuelto_en, f.comprobante_id,
               exists (select 1 from factura_de_sena s where s.empresa_id = r.empresa_id and s.cobro_id = r.cobro_id
                         and factura_de_estadia_sigue_valiendo(s.empresa_id, s.comprobante_id)) as sena_facturada
          from resolucion_de_sena r
          left join factura_de_retencion f on f.empresa_id = r.empresa_id and f.resolucion_id = r.id
                and factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
         where r.empresa_id = ${empresa} and r.estadia_id = ${estadiaId} and r.tipo = 'RETENCION'
           and not exists (select 1 from anulacion_de_resolucion_de_sena a where a.empresa_id = r.empresa_id and a.resolucion_id = r.id)
         order by r.resuelto_en, r.id
      `.execute(db);
      return rows.map((r) => ({
        resolucionId: r.id,
        cobroId: r.cobro_id,
        importe: r.importe,
        retenidaEn: r.resuelto_en,
        comprobanteId: r.comprobante_id,
        senaFacturada: r.sena_facturada,
      }));
    },
    async insertar(empresa, alta) {
      await db
        .insertInto("factura_de_retencion")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          estadia_id: alta.estadiaId,
          cobro_id: alta.cobroId,
          resolucion_id: alta.resolucionId,
          comprobante_id: alta.comprobanteId,
          alicuota: alta.alicuota,
          huella: alta.huella,
          hecha_por: alta.hechaPor,
          hecha_en: alta.hechaEn,
        })
        .execute();
    },
  };
}
