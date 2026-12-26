import { sql, type Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { MOTIVOS_QUE_NO_SON_ANULACION, motivoParaMostrar } from "../dominio/motivo";
import {
  quePasoConElProducto,
  type QuePasoConElProducto,
} from "../dominio/que-paso-con-el-producto";
import { ascendenciaDeCopias } from "./ascendencia-de-copias";
import type { VentasDb } from "./esquema";

/**
 * EL INFORME DE ANULACIONES (dueño, 25/12/2026): lo que las personas anularon en un período, por sucursal. Solo lee.
 *
 * REGLA ÚNICA PARA NO CONTAR DOS VECES (los tres orígenes no se pisan):
 *  - PRODUCTO: una línea anulada. Sale de la cuenta: ni el total de la cuenta ni el ticket que después se emita la incluyen.
 *  - CUENTA: una cuenta anulada. Su importe es su total, que es el de las líneas que seguían vigentes. Una cuenta anulada no tiene ticket.
 *  - TICKET: un ticket anulado. Su importe es el del ejemplar que se anuló, que solo tiene líneas que no estaban anuladas.
 * Afuera: lo que anula el sistema (mesa liberada, unir, dividir) y los traslados, igual que el control del cierre.
 *
 * NINGÚN TOTAL SUMA LOS TRES TIPOS (dueño, DEC-IDE-016): ni uno general, ni por persona, ni por producto. «Por persona» va por (persona, tipo) y «Por producto» por (tipo, producto): así la misma venta no aparece contada dos veces.
 * Los importes los suma la base en decimal exacto y salen como texto.
 */
export type TipoDeAnulacion = "PRODUCTO" | "CUENTA" | "TICKET";

export type AnulacionDelInforme = Readonly<{
  tipo: TipoDeAnulacion;
  quien: string;
  cuando: Date;
  producto: string | null;
  cantidad: string | null;
  importe: string;
  motivo: string;
  mesa: number | null;
  ticket: number | null;
  /** Solo en PRODUCTO: si la línea había salido en una comanda. */
  enviada: boolean | null;
  /** Solo en PRODUCTO: ver `quePasoConElProducto`. */
  quePaso: QuePasoConElProducto | null;
}>;

export type InformeDeAnulaciones = Readonly<{
  detalle: readonly AnulacionDelInforme[];
  porPersona: readonly Readonly<{
    tipo: TipoDeAnulacion;
    quien: string;
    anulaciones: number;
    importe: string;
  }>[];
  porProducto: readonly Readonly<{
    tipo: TipoDeAnulacion;
    producto: string;
    cantidad: string;
    importe: string;
  }>[];
}>;

/** Más que esto no se muestra: nunca una lista que parezca completa y no lo sea. */
export const TOPE_DE_FILAS_DEL_INFORME = 2000;

export interface LecturasDeAnulaciones {
  /** `null`: hay más de `TOPE_DE_FILAS_DEL_INFORME` anulaciones en el período. */
  informeDeAnulaciones(
    empresa: EmpresaId,
    sucursal: SucursalId,
    desde: FechaCivil,
    hasta: FechaCivil,
  ): Promise<InformeDeAnulaciones | null>;
}

type Fila = Record<string, unknown>;
const texto = (v: unknown): string => String(v);
const opcional = (v: unknown): string | null => (v === null || v === undefined ? null : texto(v));

export function crearLecturasDeAnulaciones(db: Kysely<VentasDb>): LecturasDeAnulaciones {
  return {
    async informeDeAnulaciones(empresa, sucursal, desde, hasta) {
      // `bajas`: una fila por anulación. `renglones`: los productos que abarca cada una (para el total por producto).
      // `lineas`: lo ANULADO de cada línea. Anular una parte anula la línea entera y deja lo que queda en una copia `RESTO`: se descuenta.
      const base = sql`
        with recursive lineas as (
          select l.id, l.cuenta_id, l.producto_id, l.descripcion, l.cantidad - coalesce(queda.cantidad, 0) as cantidad,
                 l.anulada_por as quien, l.anulada_en as cuando, coalesce(l.motivo_de_anulacion, '') as motivo,
                 round(coalesce(l.importe_fijo, l.precio_unitario * l.cantidad), 2) - coalesce(queda.importe, 0) as importe
            from linea_cuenta l
            join cuenta_consumo c on c.empresa_id = l.empresa_id and c.id = l.cuenta_id
            left join lateral (
              select sum(r.cantidad) as cantidad, sum(round(coalesce(r.importe_fijo, r.precio_unitario * r.cantidad), 2)) as importe
                from linea_copiada k join linea_cuenta r on r.empresa_id = k.empresa_id and r.id = k.linea_nueva_id
               where k.empresa_id = l.empresa_id and k.linea_origen_id = l.id and k.modo = 'RESTO'
            ) queda on true
           where l.empresa_id = ${empresa} and c.sucursal_id = ${sucursal} and l.estado = 'ANULADA'
             and fecha_de_negocio_de(l.empresa_id, c.sucursal_id, l.anulada_en) between ${desde}::date and ${hasta}::date
             and not exists (select 1 from linea_copiada k where k.empresa_id = l.empresa_id and k.linea_origen_id = l.id and k.modo <> 'RESTO')
             and coalesce(l.motivo_de_anulacion, '') <> all(${MOTIVOS_QUE_NO_SON_ANULACION}::text[])
        ), cuentas as (
          select c.id, c.total_provisorio as importe, c.resuelta_por as quien, c.resuelta_en as cuando, coalesce(c.motivo, '') as motivo
            from cuenta_consumo c
           where c.empresa_id = ${empresa} and c.sucursal_id = ${sucursal} and c.estado = 'ANULADA'
             and fecha_de_negocio_de(c.empresa_id, c.sucursal_id, c.resuelta_en) between ${desde}::date and ${hasta}::date
             and coalesce(c.motivo, '') <> all(${MOTIVOS_QUE_NO_SON_ANULACION}::text[])
        ), tickets as (
          select t.id, t.cuenta_id, t.numero, k.ejemplar_base_id, e.total as importe, k.hecha_por as quien, k.hecha_en as cuando, k.motivo
            from ticket_correccion k
            join ticket t on t.empresa_id = k.empresa_id and t.id = k.ticket_id
            join ticket_ejemplar e on e.empresa_id = k.empresa_id and e.id = k.ejemplar_base_id
           where k.empresa_id = ${empresa} and t.sucursal_id = ${sucursal} and k.tipo = 'ANULACION'
             and k.fecha_negocio between ${desde}::date and ${hasta}::date
        ), ascendencia (linea_id, nodo, nivel) as (
          ${ascendenciaDeCopias(empresa, sql`select id from lineas`)}
        ), bajas as (
          select 'PRODUCTO' as tipo, l.quien, l.cuando, l.descripcion as producto, l.cantidad, l.importe, l.motivo, l.cuenta_id,
                 null::integer as ticket,
                 exists (select 1 from ascendencia a join renglon_de_envio r on r.empresa_id = ${empresa} and r.linea_id = a.nodo where a.linea_id = l.id) as enviada,
                 (select a.destino from anulacion_posterior a where a.empresa_id = ${empresa} and a.linea_id = l.id) as destino
            from lineas l
          union all
          select 'CUENTA', quien, cuando, null, null, importe, motivo, id, null, null, null from cuentas
          union all
          select 'TICKET', quien, cuando, null, null, importe, motivo, cuenta_id, numero, null, null from tickets
        ), renglones as (
          select 'PRODUCTO' as tipo, producto_id, descripcion, cantidad, importe, cuando from lineas
          union all
          select 'CUENTA', l.producto_id, l.descripcion, l.cantidad, round(coalesce(l.importe_fijo, l.precio_unitario * l.cantidad), 2), c.cuando
            from cuentas c
            join linea_cuenta l on l.empresa_id = ${empresa} and l.cuenta_id = c.id and l.estado = 'VIGENTE'
          union all
          select 'TICKET', l.producto_id, l.descripcion, r.cantidad, r.importe, t.cuando
            from tickets t
            join ejemplar_linea r on r.empresa_id = ${empresa} and r.ejemplar_id = t.ejemplar_base_id
            join linea_cuenta l on l.empresa_id = r.empresa_id and l.id = r.linea_cuenta_id
        )`;

      const detalle = await sql<Fila>`${base}
        select b.tipo, b.quien, b.cuando, b.producto, b.cantidad::text as cantidad, b.importe::numeric(18,2)::text as importe, b.motivo,
               b.ticket, b.enviada, b.destino, m.numero as mesa
          from bajas b
          left join ocupacion_de_mesa o on o.empresa_id = ${empresa} and o.cuenta_id = b.cuenta_id
          -- Una parte de una cuenta dividida no ocupa mesa: la mesa es la de la cuenta madre.
          left join parte_de_division p on p.empresa_id = ${empresa} and p.cuenta_id = b.cuenta_id
          left join division_de_cuenta d on d.empresa_id = ${empresa} and d.id = p.division_id
          left join ocupacion_de_mesa om on om.empresa_id = ${empresa} and om.cuenta_id = d.cuenta_madre_id
          left join mesa m on m.empresa_id = ${empresa} and m.id = coalesce(o.mesa_id, om.mesa_id)
         order by b.cuando, b.tipo, b.producto
         limit ${TOPE_DE_FILAS_DEL_INFORME + 1}`.execute(db);
      if (detalle.rows.length > TOPE_DE_FILAS_DEL_INFORME) return null;

      const personas = await sql<Fila>`${base}
        select tipo, quien, count(*)::int as anulaciones, sum(importe)::numeric(18,2)::text as importe
          from bajas group by tipo, quien order by tipo, sum(importe) desc, quien`.execute(db);
      const productos = await sql<Fila>`${base}
        select tipo, (array_agg(descripcion order by cuando desc))[1] as producto, sum(cantidad)::text as cantidad,
               sum(importe)::numeric(18,2)::text as importe
          from renglones group by tipo, producto_id order by tipo, sum(importe) desc, 2`.execute(
        db,
      );

      return {
        detalle: detalle.rows.map((f) => ({
          tipo: f["tipo"] as TipoDeAnulacion,
          quien: texto(f["quien"]),
          cuando: new Date(f["cuando"] as string | Date),
          producto: opcional(f["producto"]),
          cantidad: opcional(f["cantidad"]),
          importe: texto(f["importe"]),
          motivo: motivoParaMostrar(texto(f["motivo"])),
          mesa: f["mesa"] === null ? null : Number(f["mesa"]),
          ticket: f["ticket"] === null ? null : Number(f["ticket"]),
          enviada: f["enviada"] === null ? null : f["enviada"] === true,
          quePaso:
            f["tipo"] === "PRODUCTO"
              ? quePasoConElProducto({
                  destino: opcional(f["destino"]),
                  enviada: f["enviada"] === true,
                })
              : null,
        })),
        porPersona: personas.rows.map((f) => ({
          tipo: f["tipo"] as TipoDeAnulacion,
          quien: texto(f["quien"]),
          anulaciones: Number(f["anulaciones"]),
          importe: texto(f["importe"]),
        })),
        porProducto: productos.rows.map((f) => ({
          tipo: f["tipo"] as TipoDeAnulacion,
          producto: texto(f["producto"]),
          cantidad: texto(f["cantidad"]),
          importe: texto(f["importe"]),
        })),
      };
    },
  };
}
