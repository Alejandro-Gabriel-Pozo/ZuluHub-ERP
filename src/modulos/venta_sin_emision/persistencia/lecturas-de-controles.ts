import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";
import {
  crearLecturasDeCobros,
  delAlcance,
  SIN_COBRO_VINCULADO,
  type Alcance,
  type LecturasDeCobros,
} from "./lecturas-de-cobros";

export type {
  Alcance,
  BusquedaDeCobro,
  CobroParaVincular,
  CobroVinculado,
  CursorDeCobros,
  FiltroDeCobros,
  TipoDeCobro,
} from "./lecturas-de-cobros";

/**
 * Las lecturas de los controles de «Comprobantes de venta cargados» (CVC-4a-2; DEC-CVC-008): solo informan, nunca bloquean y nunca escriben. Cada una es UNA sola sentencia, así que lo que cruza varias tablas (comprobante,
 * vínculos, cobros y anulaciones de caja) se lee con un solo snapshot. Los importes salen como texto decimal (`numeric(18,2)`), nunca como `number`. Las páginas tienen orden total (el último campo es el `id`, único), así
 * que dos páginas seguidas no repiten ni saltean filas. `sucursales`: `null` es todo el alcance de la empresa; una lista vacía no ve nada (cierra, no supone).
 */

/** Un tramo de números sin registro vigente en un (punto, tipo), de `desde` a `hasta` inclusive. */
export type TramoSinNumero = Readonly<{
  puntoId: string;
  puntoNumero: number;
  sucursalId: string;
  tipo: string;
  desde: number;
  hasta: number;
}>;

export type FacturaDelControl = Readonly<{
  comprobanteId: string;
  sucursalId: string;
  puntoNumero: number;
  tipo: string;
  numero: number;
  fecha: string;
  clienteId: string | null;
  receptorNombre: string | null;
  total: string;
  aCuenta: boolean;
  medioDePagoId: string | null;
}>;

export type FacturaSinCobro = FacturaDelControl;
export type FacturaConDiferencia = FacturaDelControl &
  Readonly<{
    sumaDeCobros: string;
    diferencia: string;
    /** Lo que sobró de sus cobros sin facturar (0222): cobrado, no devuelto y no vinculado a ningún comprobante. */
    restoSinFacturar: string;
  }>;

export type VinculoConCobroAnulado = Readonly<{
  vinculoId: string;
  comprobanteId: string;
  sucursalId: string;
  puntoNumero: number;
  tipo: string;
  numero: number;
  cobroId: string;
  importeCubierto: string;
}>;

/** La posición de una página de comprobantes (orden: fecha del comprobante y id, de más nuevo a más viejo). */
export type CursorDeComprobantes = Readonly<{ fecha: string; id: string }>;
export interface LecturasDeControles extends LecturasDeCobros {
  /** Los tramos de números sin registro vigente por (punto, tipo): entre el número inicial (o el menor cargado si no hay inicial) y el mayor cargado. Lo pendiente cuenta como cargado; lo anulado, no. */
  huecosDeNumeracion(
    empresa: EmpresaId,
    alcance: Alcance,
    limite: number,
  ): Promise<readonly TramoSinNumero[]>;
  /** Las facturas REGISTRADAS sin ningún vínculo vigente con un cobro. */
  facturasSinCobroVinculado(
    empresa: EmpresaId,
    alcance: Alcance,
    despuesDe: CursorDeComprobantes | null,
    limite: number,
  ): Promise<readonly FacturaSinCobro[]>;
  /** Las facturas REGISTRADAS con vínculos vigentes cuyo total no es la suma de lo que cubren (la diferencia es total menos suma), y todo comprobante (también tique o nota) a cuyos cobros les sobra plata sin facturar. */
  diferenciasContraLaCaja(
    empresa: EmpresaId,
    alcance: Alcance,
    despuesDe: CursorDeComprobantes | null,
    limite: number,
  ): Promise<readonly FacturaConDiferencia[]>;
  /** Los vínculos vigentes cuyo cobro se anuló en caja después (red de seguridad: caja ya no deja anular un cobro vinculado). */
  vinculosConCobroAnulado(
    empresa: EmpresaId,
    alcance: Alcance,
    despuesDe: string | null,
    limite: number,
  ): Promise<readonly VinculoConCobroAnulado[]>;
}

type FilaDeFactura = {
  comprobante_id: string;
  sucursal_id: string;
  punto_numero: number;
  tipo: string;
  numero: number;
  fecha: string;
  cliente_id: string | null;
  receptor_nombre: string | null;
  total: string;
  a_cuenta: boolean;
  medio_de_pago_id: string | null;
};

const aFactura = (f: FilaDeFactura): FacturaDelControl => ({
  comprobanteId: f.comprobante_id,
  sucursalId: f.sucursal_id,
  puntoNumero: f.punto_numero,
  tipo: f.tipo,
  numero: f.numero,
  fecha: f.fecha,
  clienteId: f.cliente_id,
  receptorNombre: f.receptor_nombre,
  total: f.total,
  aCuenta: f.a_cuenta,
  medioDePagoId: f.medio_de_pago_id,
});

export function crearLecturasDeControles(db: Kysely<VentaSinEmisionDb>): LecturasDeControles {
  return {
    ...crearLecturasDeCobros(db),
    async huecosDeNumeracion(empresa, alcance, limite) {
      if (alcance !== null && alcance.length === 0) return [];
      const { rows } = await sql<{
        punto_id: string;
        punto_numero: number;
        sucursal_id: string;
        tipo: string;
        desde: number;
        hasta: number;
      }>`
        WITH cargados AS (
          SELECT c.punto_de_venta_externo_id AS punto_id, c.tipo, c.numero,
                 lag(c.numero) OVER (PARTITION BY c.punto_de_venta_externo_id, c.tipo ORDER BY c.numero) AS anterior
            FROM comprobante_de_venta_cargado c
           WHERE c.empresa_id = ${empresa} AND c.estado <> 'ANULADO' ${delAlcance(sql.ref("c.sucursal_id"), alcance)}
        ), tramos AS (
          SELECT g.punto_id, g.tipo,
                 COALESCE(g.anterior, i.numero - 1, g.numero - 1) + 1 AS desde, g.numero - 1 AS hasta
            FROM cargados g
            LEFT JOIN numero_inicial_de_punto_externo i
              ON i.empresa_id = ${empresa} AND i.punto_id = g.punto_id AND i.tipo = g.tipo
        )
        SELECT t.punto_id, p.numero AS punto_numero, p.sucursal_id, t.tipo, t.desde, t.hasta
          FROM tramos t
          JOIN punto_de_venta_externo p ON p.empresa_id = ${empresa} AND p.id = t.punto_id
         WHERE t.desde <= t.hasta
         ORDER BY p.numero, t.tipo, t.desde, p.id
         LIMIT ${limite}`.execute(db);
      return rows.map((r) => ({
        puntoId: r.punto_id,
        puntoNumero: r.punto_numero,
        sucursalId: r.sucursal_id,
        tipo: r.tipo,
        desde: Number(r.desde),
        hasta: Number(r.hasta),
      }));
    },

    async facturasSinCobroVinculado(empresa, alcance, despuesDe, limite) {
      if (alcance !== null && alcance.length === 0) return [];
      const { rows } = await sql<FilaDeFactura>`
        SELECT c.id AS comprobante_id, c.sucursal_id, p.numero AS punto_numero, c.tipo, c.numero,
               c.fecha_del_comprobante::text AS fecha, c.cliente_id, c.receptor_nombre, c.total::text AS total,
               c.a_cuenta, c.medio_de_pago_id
          FROM comprobante_de_venta_cargado c
          JOIN punto_de_venta_externo p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_externo_id
         WHERE c.empresa_id = ${empresa} AND c.estado = 'REGISTRADO' AND c.clase = 'FACTURA'
           ${delAlcance(sql.ref("c.sucursal_id"), alcance)}
           AND ${SIN_COBRO_VINCULADO}
           ${despuesDe === null ? sql`` : sql`AND (c.fecha_del_comprobante, c.id) < (${despuesDe.fecha}::date, ${despuesDe.id}::uuid)`}
         ORDER BY c.fecha_del_comprobante DESC, c.id DESC
         LIMIT ${limite}`.execute(db);
      return rows.map(aFactura);
    },

    async diferenciasContraLaCaja(empresa, alcance, despuesDe, limite) {
      if (alcance !== null && alcance.length === 0) return [];
      const { rows } = await sql<
        FilaDeFactura & { suma: string; diferencia: string; resto: string }
      >`
        SELECT c.id AS comprobante_id, c.sucursal_id, p.numero AS punto_numero, c.tipo, c.numero,
               c.fecha_del_comprobante::text AS fecha, c.cliente_id, c.receptor_nombre, c.total::text AS total,
               c.a_cuenta, c.medio_de_pago_id, s.suma::text AS suma, (c.total - s.suma)::text AS diferencia, r.resto::numeric(18,2)::text AS resto
          FROM comprobante_de_venta_cargado c
          JOIN punto_de_venta_externo p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_externo_id
          JOIN (SELECT v.comprobante_id, sum(v.importe_cubierto) AS suma
                  FROM vinculo_de_cobro_de_venta_cargada v
                 WHERE v.empresa_id = ${empresa} AND v.vigente
                 GROUP BY v.comprobante_id) s ON s.comprobante_id = c.id
         -- 0222: lo que sobró de sus cobros sin facturar. Por origen: lo que queda libre (no devuelto ni vinculado), hasta lo que sus cobros tienen sin cubrir en este comprobante.
         CROSS JOIN LATERAL (
           SELECT coalesce(sum(greatest(0, least(o.sin_cubrir,
                    movimiento_de_dinero_devolvible_de_origen(${empresa}, o.origen_tipo, o.origen_id)
                      - (SELECT coalesce(sum(w.importe_cubierto), 0)
                           FROM vinculo_de_cobro_de_venta_cargada w
                           JOIN cobro x ON x.empresa_id = w.empresa_id AND x.movimiento_id = w.cobro_id
                          WHERE w.empresa_id = ${empresa} AND w.vigente AND x.origen_tipo = o.origen_tipo AND x.origen_id = o.origen_id)))), 0) AS resto
             FROM (SELECT co.origen_tipo, co.origen_id, sum(mc.importe - v.importe_cubierto) AS sin_cubrir
                     FROM vinculo_de_cobro_de_venta_cargada v
                     JOIN cobro co ON co.empresa_id = v.empresa_id AND co.movimiento_id = v.cobro_id
                     JOIN movimiento_caja mc ON mc.empresa_id = v.empresa_id AND mc.id = v.cobro_id
                    WHERE v.empresa_id = ${empresa} AND v.comprobante_id = c.id AND v.vigente
                    GROUP BY co.origen_tipo, co.origen_id) o) r
         WHERE c.empresa_id = ${empresa} AND c.estado = 'REGISTRADO' AND ((c.clase = 'FACTURA' AND c.total <> s.suma) OR r.resto > 0)
           ${delAlcance(sql.ref("c.sucursal_id"), alcance)}
           ${despuesDe === null ? sql`` : sql`AND (c.fecha_del_comprobante, c.id) < (${despuesDe.fecha}::date, ${despuesDe.id}::uuid)`}
         ORDER BY c.fecha_del_comprobante DESC, c.id DESC
         LIMIT ${limite}`.execute(db);
      return rows.map((f) => ({
        ...aFactura(f),
        sumaDeCobros: f.suma,
        diferencia: f.diferencia,
        restoSinFacturar: f.resto,
      }));
    },

    async vinculosConCobroAnulado(empresa, alcance, despuesDe, limite) {
      if (alcance !== null && alcance.length === 0) return [];
      const { rows } = await sql<{
        vinculo_id: string;
        comprobante_id: string;
        sucursal_id: string;
        punto_numero: number;
        tipo: string;
        numero: number;
        cobro_id: string;
        importe_cubierto: string;
      }>`
        SELECT v.id AS vinculo_id, c.id AS comprobante_id, c.sucursal_id, p.numero AS punto_numero, c.tipo, c.numero,
               v.cobro_id, v.importe_cubierto::text AS importe_cubierto
          FROM vinculo_de_cobro_de_venta_cargada v
          JOIN comprobante_de_venta_cargado c ON c.empresa_id = v.empresa_id AND c.id = v.comprobante_id
          JOIN punto_de_venta_externo p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_externo_id
         WHERE v.empresa_id = ${empresa} AND v.vigente ${delAlcance(sql.ref("c.sucursal_id"), alcance)}
           AND EXISTS (SELECT 1 FROM movimiento_caja a WHERE a.empresa_id = v.empresa_id AND a.anula_a = v.cobro_id)
           ${despuesDe === null ? sql`` : sql`AND v.id > ${despuesDe}::uuid`}
         ORDER BY v.id
         LIMIT ${limite}`.execute(db);
      return rows.map((r) => ({
        vinculoId: r.vinculo_id,
        comprobanteId: r.comprobante_id,
        sucursalId: r.sucursal_id,
        puntoNumero: r.punto_numero,
        tipo: r.tipo,
        numero: r.numero,
        cobroId: r.cobro_id,
        importeCubierto: r.importe_cubierto,
      }));
    },
  };
}
