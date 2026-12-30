import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ReservasDb } from "./esquema";

/**
 * La factura de cada cobro de seña y cuánto de ella descontó cada facturación (0303). Solo alta. Cuánto está facturado en firme y cuánto ya se descontó lo dice la base
 * (`sena_facturada_en_firme`, `sena_descontada_vigente`): una sola regla.
 */
export type SenaDeLaEstadia = Readonly<{
  cobroId: string;
  /** El importe cobrado (texto decimal). */
  cobrado: string;
  /** La factura de esta seña que sigue valiendo, o `null`. */
  factura: Readonly<{
    comprobanteId: string;
    alicuota: string | null;
    autorizada: boolean;
    /** A quién se le facturó la seña: solo se descuenta en una factura al mismo. */
    documento: Readonly<{ tipo: string; numero: string | null }>;
  }> | null;
  facturadoEnFirme: string;
  descontado: string;
}>;

export type AltaDeFacturaDeSena = Readonly<{
  id: string;
  sucursalId: string;
  estadiaId: string;
  cobroId: string;
  comprobanteId: string;
  alicuota: string | null;
  huella: string;
  hechaPor: string;
  hechaEn: Date;
}>;

export interface RepositorioDeSenasFacturadas {
  porId(
    empresa: EmpresaId,
    id: string,
  ): Promise<Readonly<{ cobroId: string; comprobanteId: string; huella: string }> | null>;
  /** Los cobros de seña de la estadía, del más viejo al más nuevo. */
  deLaEstadia(empresa: EmpresaId, estadiaId: string): Promise<readonly SenaDeLaEstadia[]>;
  insertar(empresa: EmpresaId, alta: AltaDeFacturaDeSena): Promise<void>;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeSenas(db: Kysely<ReservasDb>): RepositorioDeSenasFacturadas {
  return {
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const f = await db
        .selectFrom("factura_de_sena")
        .select(["cobro_id", "comprobante_id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined
        ? null
        : { cobroId: f.cobro_id, comprobanteId: f.comprobante_id, huella: f.huella };
    },
    async deLaEstadia(empresa, estadiaId) {
      const { rows } = await sql<{
        cobro_id: string;
        cobrado: string;
        comprobante_id: string | null;
        alicuota: string | null;
        estado: string | null;
        doc_tipo: string | null;
        doc_numero: string | null;
        en_firme: string;
        descontado: string;
      }>`
        select c.id as cobro_id, m.importe::text as cobrado, f.comprobante_id, f.alicuota, k.estado,
               k.receptor_documento_tipo as doc_tipo, k.receptor_documento_numero as doc_numero,
               sena_facturada_en_firme(c.empresa_id, c.id)::numeric(18,2)::text as en_firme,
               sena_descontada_vigente(c.empresa_id, c.id)::numeric(18,2)::text as descontado
          from cobro_de_reserva c
          join movimiento_de_dinero m on m.empresa_id = c.empresa_id and m.id = c.ingreso_id
          left join factura_de_sena f on f.empresa_id = c.empresa_id and f.cobro_id = c.id
                and factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)
          left join comprobante k on k.empresa_id = f.empresa_id and k.id = f.comprobante_id
         where c.empresa_id = ${empresa} and c.estadia_id = ${estadiaId} and c.tipo = 'SENA'
         order by c.cobrado_en, c.id
      `.execute(db);
      return rows.map((r) => ({
        cobroId: r.cobro_id,
        cobrado: r.cobrado,
        factura:
          r.comprobante_id === null
            ? null
            : {
                comprobanteId: r.comprobante_id,
                alicuota: r.alicuota,
                autorizada: r.estado === "AUTORIZADO",
                documento: { tipo: r.doc_tipo as string, numero: r.doc_numero },
              },
        facturadoEnFirme: r.en_firme,
        descontado: r.descontado,
      }));
    },
    async insertar(empresa, alta) {
      await db
        .insertInto("factura_de_sena")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          estadia_id: alta.estadiaId,
          cobro_id: alta.cobroId,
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
