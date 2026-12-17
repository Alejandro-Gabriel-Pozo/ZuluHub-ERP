import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/** Una línea de una compra confirmada de la que todavía se puede devolver algo (recibido vigente por encima de lo ya devuelto y vigente). */
export type LineaParaDevolverDeUnaCompra = Readonly<{
  recepcionId: string;
  /** El número de la compra (de la empresa). */
  compraNumero: number;
  /** Jornada de la compra (`YYYY-MM-DD`). */
  fechaNegocio: string;
  linea: number;
  productoId: string;
  /** Lo recibido vigente de la línea (ya con las correcciones), en la unidad base del producto, texto decimal exacto. */
  recibido: string;
}>;

export type LecturaDeComprasParaDevolver = (
  empresa: EmpresaId,
  filtro: Readonly<{ proveedorId: string; sucursalId: string; limiteDeCompras: number }>,
) => Promise<readonly LineaParaDevolverDeUnaCompra[]>;

/**
 * Las líneas de las compras CONFIRMADAS de un proveedor en una sucursal con algo por devolver (recibido vigente mayor que lo devuelto vigente), de las `limiteDeCompras` compras más recientes que tengan
 * alguna, de la más nueva a la más vieja. Todo filtra por empresa. Solo informa: el tope lo impone la base al guardar la devolución (0084 y 0194).
 */
export async function lineasParaDevolverDe(
  db: Kysely<ComprasDb>,
  empresa: EmpresaId,
  filtro: Readonly<{ proveedorId: string; sucursalId: string; limiteDeCompras: number }>,
): Promise<readonly LineaParaDevolverDeUnaCompra[]> {
  if (!esUuid(filtro.proveedorId) || !esUuid(filtro.sucursalId)) return [];
  const { rows } = await sql<{
    recepcion_id: string;
    compra_numero: number;
    fecha_negocio: string;
    linea: number;
    producto_id: string;
    recibido: string;
  }>`
    with con_saldo as (
      select r.id as recepcion_id, r.numero as compra_numero, r.fecha_negocio::text as fecha_negocio, r.registrado_en,
             l.numero as linea, l.producto_id, s.cantidad_recibida as recibido
        from recepcion r
        join linea_de_recepcion l on l.empresa_id = r.empresa_id and l.recepcion_id = r.id
        join saldo_de_linea_de_recepcion s on s.empresa_id = l.empresa_id and s.recepcion_id = l.recepcion_id and s.numero = l.numero
       where r.empresa_id = ${empresa} and r.proveedor_id = ${filtro.proveedorId} and r.sucursal_id = ${filtro.sucursalId} and r.estado = 'CONFIRMADA'
         and s.cantidad_recibida > coalesce((
           select sum(ld.cantidad)
             from linea_de_devolucion ld
             join devolucion_a_proveedor d on d.id = ld.devolucion_id and d.empresa_id = ld.empresa_id
            where ld.empresa_id = r.empresa_id and ld.recepcion_id = r.id and ld.linea_de_recepcion = l.numero and d.estado = 'CONFIRMADA'), 0)
    ), recientes as (
      select recepcion_id from con_saldo group by recepcion_id, registrado_en
       order by registrado_en desc, recepcion_id desc limit ${filtro.limiteDeCompras}
    )
    select c.recepcion_id, c.compra_numero, c.fecha_negocio, c.linea, c.producto_id, c.recibido::text as recibido
      from con_saldo c join recientes using (recepcion_id)
     order by c.registrado_en desc, c.recepcion_id desc, c.linea
  `.execute(db);
  return rows.map((f) => ({
    recepcionId: f.recepcion_id,
    compraNumero: f.compra_numero,
    fechaNegocio: f.fecha_negocio,
    linea: f.linea,
    productoId: f.producto_id,
    recibido: f.recibido,
  }));
}
