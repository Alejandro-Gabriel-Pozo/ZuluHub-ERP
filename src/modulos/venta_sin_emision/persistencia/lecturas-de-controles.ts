import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

/**
 * Las lecturas de los controles de «Comprobantes de venta cargados» (CVC-4a-2; DEC-CVC-008): solo informan, nunca bloquean y nunca escriben. Cada una es UNA sola sentencia, así que lo que cruza varias tablas (comprobante,
 * vínculos, cobros y anulaciones de caja) se lee con un solo snapshot. Los importes salen como texto decimal (`numeric(18,2)`), nunca como `number`. Las páginas tienen orden total (el último campo es el `id`, único), así
 * que dos páginas seguidas no repiten ni saltean filas. `sucursales`: `null` es todo el alcance de la empresa; una lista vacía no ve nada (cierra, no supone).
 */

export type Alcance = readonly string[] | null;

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

export type TipoDeCobro = "TICKET" | "INGRESO_DE_DINERO" | "OTRO";

export type CobroParaVincular = Readonly<{
  cobroId: string;
  sucursalId: string;
  cajaId: string;
  caja: string;
  registradoEn: Date;
  fechaDeNegocio: string;
  medioTipo: string | null;
  medioNombre: string | null;
  importe: string;
  /** Cuánto de este cobro se puede vincular hoy (0216): lo no devuelto de su origen que no cubren otros vínculos, hasta su importe. `null` si ya está vinculado. */
  disponible: string | null;
  tipo: TipoDeCobro;
  /** El número del ticket cobrado; `null` si el cobro no es de un ticket. */
  ticketNumero: number | null;
  /** Si el cobro ya está en un comprobante vigente: cuál (tipo, punto y número). */
  vinculadoA: Readonly<{
    comprobanteId: string;
    tipo: string;
    puntoNumero: number;
    numero: number;
  }> | null;
}>;

/** La posición de una página de comprobantes (orden: fecha del comprobante y id, de más nuevo a más viejo). */
export type CursorDeComprobantes = Readonly<{ fecha: string; id: string }>;
/** La posición de una página de cobros (orden: hora del movimiento e id, de más nuevo a más viejo). */
export type CursorDeCobros = Readonly<{ registradoEn: Date; id: string }>;

export type FiltroDeCobros = Readonly<{
  /** `YYYY-MM-DD` de la jornada de caja (la fecha de negocio de la sesión), inclusive. */
  desde?: string | undefined;
  hasta?: string | undefined;
  tipo?: TipoDeCobro | undefined;
  sucursalId?: string | undefined;
  soloLibres?: boolean | undefined;
  /** Lo buscado, ya interpretado: coincide el número de ticket O el importe del cobro (igual exacto). */
  buscar?: BusquedaDeCobro | undefined;
}>;

/** Al menos uno de los dos; el importe es texto decimal («67800.00»). */
export type BusquedaDeCobro = Readonly<{
  ticketNumero?: number | undefined;
  importe?: string | undefined;
}>;

/** Un cobro que hoy está vinculado a un comprobante. */
export type CobroVinculado = Readonly<{
  cobroId: string;
  tipo: TipoDeCobro;
  ticketNumero: number | null;
  caja: string;
  registradoEn: Date;
  fechaDeNegocio: string;
  medioTipo: string | null;
  medioNombre: string | null;
  importe: string;
  importeCubierto: string;
  /** Hasta cuánto de este cobro puede cubrir ESTE comprobante hoy (para recalcular al corregirlo); `null` si la base no lo deja vincular. */
  disponible: string | null;
}>;

export interface LecturasDeControles {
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
  /** Los cobros con vínculo vigente a un comprobante, en el orden en que se vincularon. */
  cobrosVinculados(empresa: EmpresaId, comprobanteId: string): Promise<readonly CobroVinculado[]>;
  /** Los cobros de caja de las sucursales del alcance, sin anular, para elegir cuáles vincular. */
  cobrosParaVincular(
    empresa: EmpresaId,
    alcance: Alcance,
    filtro: FiltroDeCobros,
    despuesDe: CursorDeCobros | null,
    limite: number,
  ): Promise<readonly CobroParaVincular[]>;
}

const ORIGEN_DE_TICKET = "ventas.cobranza_de_ticket";
const ORIGEN_DE_INGRESO = "caja.movimiento_de_dinero";

const tipoDelOrigen = (origen: string): TipoDeCobro =>
  origen === ORIGEN_DE_TICKET
    ? "TICKET"
    : origen === ORIGEN_DE_INGRESO
      ? "INGRESO_DE_DINERO"
      : "OTRO";

/** El ticket de un cobro (`cobro` es el alias `co`): su número, si el cobro es de un ticket. */
const TICKET_DEL_COBRO = sql`
          LEFT JOIN cobranza_de_ticket k ON k.empresa_id = co.empresa_id AND k.id = co.origen_id AND co.origen_tipo = ${sql.lit(ORIGEN_DE_TICKET)}
          LEFT JOIN ticket t ON t.empresa_id = k.empresa_id AND t.id = k.ticket_id`;

/** La factura (alias `c`) no tiene ningún vínculo vigente con un cobro. La usan el control y la marca de la lista: una sola regla. */
export const SIN_COBRO_VINCULADO = sql<boolean>`NOT EXISTS (SELECT 1 FROM vinculo_de_cobro_de_venta_cargada v
                            WHERE v.empresa_id = c.empresa_id AND v.comprobante_id = c.id AND v.vigente)`;

/** `AND <columna> = ANY(<alcance>)` o nada si el alcance es todo; una lista vacía no deja pasar nada. */
const delAlcance = (columna: ReturnType<typeof sql.ref>, alcance: Alcance) =>
  alcance === null ? sql`` : sql`AND ${columna} = ANY(${[...alcance]}::uuid[])`;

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

    async cobrosVinculados(empresa, comprobanteId) {
      const { rows } = await sql<{
        cobro_id: string;
        origen_tipo: string;
        ticket_numero: number | null;
        caja: string;
        registrado_en: Date;
        fecha_de_negocio: string;
        medio_tipo: string | null;
        medio_nombre: string | null;
        importe: string;
        importe_cubierto: string;
        disponible: string | null;
      }>`
        SELECT v.cobro_id, co.origen_tipo, t.numero AS ticket_numero, ca.nombre AS caja, m.registrado_en,
               s.fecha_negocio::text AS fecha_de_negocio, mp.tipo AS medio_tipo, mp.nombre AS medio_nombre,
               m.importe::text AS importe, v.importe_cubierto::text AS importe_cubierto,
               ventas_cargadas_disponible_del_cobro(v.empresa_id, v.cobro_id)::numeric(18,2)::text AS disponible
          FROM vinculo_de_cobro_de_venta_cargada v
          JOIN cobro co ON co.empresa_id = v.empresa_id AND co.movimiento_id = v.cobro_id
          JOIN movimiento_caja m ON m.empresa_id = v.empresa_id AND m.id = v.cobro_id
          JOIN sesion_caja s ON s.empresa_id = m.empresa_id AND s.id = m.sesion_id
          JOIN caja ca ON ca.empresa_id = s.empresa_id AND ca.id = s.caja_id
          LEFT JOIN medio_de_pago mp ON mp.empresa_id = m.empresa_id AND mp.id = m.medio_de_pago_id
          ${TICKET_DEL_COBRO}
         WHERE v.empresa_id = ${empresa} AND v.comprobante_id = ${comprobanteId}::uuid AND v.vigente
         ORDER BY v.vinculado_en, v.id`.execute(db);
      return rows.map((r) => ({
        cobroId: r.cobro_id,
        tipo: tipoDelOrigen(r.origen_tipo),
        ticketNumero: r.ticket_numero,
        caja: r.caja,
        registradoEn: r.registrado_en,
        fechaDeNegocio: r.fecha_de_negocio,
        medioTipo: r.medio_tipo,
        medioNombre: r.medio_nombre,
        importe: r.importe,
        importeCubierto: r.importe_cubierto,
        disponible: r.disponible,
      }));
    },

    async cobrosParaVincular(empresa, alcance, filtro, despuesDe, limite) {
      if (alcance !== null && alcance.length === 0) return [];
      const tipo = filtro.tipo;
      const { rows } = await sql<{
        cobro_id: string;
        sucursal_id: string;
        caja_id: string;
        caja: string;
        registrado_en: Date;
        fecha_de_negocio: string;
        medio_tipo: string | null;
        medio_nombre: string | null;
        importe: string;
        origen_tipo: string;
        ticket_numero: number | null;
        disponible: string | null;
        comprobante_id: string | null;
        comprobante_tipo: string | null;
        punto_numero: number | null;
        comprobante_numero: number | null;
      }>`
        SELECT m.id AS cobro_id, ca.sucursal_id, ca.id AS caja_id, ca.nombre AS caja, m.registrado_en,
               s.fecha_negocio::text AS fecha_de_negocio, mp.tipo AS medio_tipo, mp.nombre AS medio_nombre,
               m.importe::text AS importe, co.origen_tipo, t.numero AS ticket_numero, d.disponible::text AS disponible,
               cv.id AS comprobante_id, cv.tipo AS comprobante_tipo, pv.numero AS punto_numero, cv.numero AS comprobante_numero
          FROM cobro co
          JOIN movimiento_caja m ON m.empresa_id = co.empresa_id AND m.id = co.movimiento_id
          JOIN sesion_caja s ON s.empresa_id = m.empresa_id AND s.id = m.sesion_id
          JOIN caja ca ON ca.empresa_id = s.empresa_id AND ca.id = s.caja_id
          LEFT JOIN medio_de_pago mp ON mp.empresa_id = m.empresa_id AND mp.id = m.medio_de_pago_id
          ${TICKET_DEL_COBRO}
          LEFT JOIN vinculo_de_cobro_de_venta_cargada v
                 ON v.empresa_id = co.empresa_id AND v.cobro_id = co.movimiento_id AND v.vigente
          LEFT JOIN comprobante_de_venta_cargado cv ON cv.empresa_id = v.empresa_id AND cv.id = v.comprobante_id
          LEFT JOIN punto_de_venta_externo pv ON pv.empresa_id = cv.empresa_id AND pv.id = cv.punto_de_venta_externo_id
          -- 0216: la misma regla que aplica el disparador; solo se calcula para lo que todavía no está vinculado.
          LEFT JOIN LATERAL (SELECT ventas_cargadas_disponible_del_cobro(co.empresa_id, co.movimiento_id) AS disponible WHERE v.id IS NULL) d ON true
         WHERE co.empresa_id = ${empresa} ${delAlcance(sql.ref("ca.sucursal_id"), alcance)}
           AND NOT EXISTS (SELECT 1 FROM movimiento_caja a WHERE a.empresa_id = m.empresa_id AND a.anula_a = m.id)
           -- 0216: la plata ya usada en la cuenta de un cliente, devuelta o ya cubierta no se ofrece (lo ya vinculado se sigue mostrando).
           AND (v.id IS NOT NULL OR d.disponible > 0)
           ${filtro.sucursalId === undefined ? sql`` : sql`AND ca.sucursal_id = ${filtro.sucursalId}::uuid`}
           ${filtro.desde === undefined ? sql`` : sql`AND s.fecha_negocio >= ${filtro.desde}::date`}
           ${filtro.hasta === undefined ? sql`` : sql`AND s.fecha_negocio <= ${filtro.hasta}::date`}
           ${tipo === "TICKET" ? sql`AND co.origen_tipo = ${ORIGEN_DE_TICKET}` : sql``}
           ${tipo === "INGRESO_DE_DINERO" ? sql`AND co.origen_tipo = ${ORIGEN_DE_INGRESO}` : sql``}
           ${tipo === "OTRO" ? sql`AND co.origen_tipo NOT IN (${ORIGEN_DE_TICKET}, ${ORIGEN_DE_INGRESO})` : sql``}
           ${filtro.soloLibres === true ? sql`AND v.id IS NULL` : sql``}
           ${
             filtro.buscar === undefined
               ? sql``
               : sql`AND (t.numero = ${filtro.buscar.ticketNumero ?? null}::int OR m.importe = ${filtro.buscar.importe ?? null}::numeric)`
           }
           ${despuesDe === null ? sql`` : sql`AND (m.registrado_en, m.id) < (${despuesDe.registradoEn}::timestamptz, ${despuesDe.id}::uuid)`}
         ORDER BY m.registrado_en DESC, m.id DESC
         LIMIT ${limite}`.execute(db);
      return rows.map((r) => ({
        cobroId: r.cobro_id,
        sucursalId: r.sucursal_id,
        cajaId: r.caja_id,
        caja: r.caja,
        registradoEn: r.registrado_en,
        fechaDeNegocio: r.fecha_de_negocio,
        medioTipo: r.medio_tipo,
        medioNombre: r.medio_nombre,
        importe: r.importe,
        disponible: r.disponible,
        tipo: tipoDelOrigen(r.origen_tipo),
        ticketNumero: r.ticket_numero,
        vinculadoA:
          r.comprobante_id === null
            ? null
            : {
                comprobanteId: r.comprobante_id,
                tipo: r.comprobante_tipo as string,
                puntoNumero: r.punto_numero as number,
                numero: r.comprobante_numero as number,
              },
      }));
    },
  };
}
