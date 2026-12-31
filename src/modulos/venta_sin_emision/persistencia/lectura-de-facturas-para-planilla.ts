import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Una factura cargada a mano (o importada) que no está anulada, y el cobro o el ticket por el que se llegó a ella. */
export type FacturaCargadaDeUnOrigen = Readonly<{
  /** El cobro vinculado o el comprobante pedido. */
  origenId: string;
  comprobanteId: string;
  tipo: string;
  puntoDeVentaNumero: number;
  numero: number;
  estado: string;
}>;

export interface LecturaDeFacturasCargadas {
  /** Las de los vínculos VIGENTES de esos cobros. Una sola consulta. */
  deLosCobros(empresa: EmpresaId, cobroIds: readonly string[]): Promise<FacturaCargadaDeUnOrigen[]>;
  /** Esas facturas, por su id (para las que incluyen tickets a cuenta). */
  porIds(empresa: EmpresaId, ids: readonly string[]): Promise<FacturaCargadaDeUnOrigen[]>;
}

type Fila = Readonly<{
  origen_id: string;
  id: string;
  tipo: string;
  punto: number | string;
  numero: number | string;
  estado: string;
}>;

const aFactura = (f: Fila): FacturaCargadaDeUnOrigen => ({
  origenId: f.origen_id,
  comprobanteId: f.id,
  tipo: f.tipo,
  puntoDeVentaNumero: Number(f.punto),
  numero: Number(f.numero),
  estado: f.estado,
});

const uuids = (ids: readonly string[]) => [...new Set(ids)].filter((id) => ES_UUID.test(id));

export function crearLecturaDeFacturasCargadas(
  db: Kysely<VentaSinEmisionDb>,
): LecturaDeFacturasCargadas {
  return {
    async deLosCobros(empresa, cobroIds) {
      const validos = uuids(cobroIds);
      if (validos.length === 0) return [];
      const filas = await sql<Fila>`
        select v.cobro_id as origen_id, c.id, c.tipo, p.numero as punto, c.numero, c.estado
          from vinculo_de_cobro_de_venta_cargada v
          join comprobante_de_venta_cargado c on c.empresa_id = v.empresa_id and c.id = v.comprobante_id
          join punto_de_venta_externo p on p.empresa_id = c.empresa_id and p.id = c.punto_de_venta_externo_id
         where v.empresa_id = ${empresa} and v.vigente and c.clase = 'FACTURA' and c.estado <> 'ANULADO'
           and v.cobro_id = any(${validos}::uuid[])
         order by p.numero, c.numero`.execute(db);
      return filas.rows.map(aFactura);
    },

    async porIds(empresa, ids) {
      const validos = uuids(ids);
      if (validos.length === 0) return [];
      const filas = await sql<Fila>`
        select c.id as origen_id, c.id, c.tipo, p.numero as punto, c.numero, c.estado
          from comprobante_de_venta_cargado c
          join punto_de_venta_externo p on p.empresa_id = c.empresa_id and p.id = c.punto_de_venta_externo_id
         where c.empresa_id = ${empresa} and c.clase = 'FACTURA' and c.estado <> 'ANULADO' and c.id = any(${validos}::uuid[])`.execute(
        db,
      );
      return filas.rows.map(aFactura);
    },
  };
}
