import { sql, type Kysely } from "kysely";
import { SIN_COBRO_VINCULADO } from "./lecturas-de-controles";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

/**
 * Las lecturas de la LISTA y del DETALLE de los comprobantes cargados (CVC-3b-1): solo leen, nunca escriben. Cada una es una sentencia (la lista) o un puñado dentro de UNA transacción de solo lectura (el detalle), así que lo que se ve sale de un solo snapshot.
 * Los importes salen como texto decimal (`numeric(18,2)`), nunca como `number`; las fechas, `YYYY-MM-DD`. NUNCA salen la clave de idempotencia ni la huella (ni de la lista ni del detalle): no están en ninguna columna que se lea.
 * El detalle trae también lo que anular y corregir necesitan: la `version` de la fila (la mandan de vuelta para detectar que otra persona lo tocó), el punto con el que se cargó y el concepto de cada línea. Todo filtra por empresa Y por sucursal: la lista, por la UNA sucursal que resolvió el servidor; el detalle, por las del alcance de la persona. El orden es total y no depende de lo que se cargue después: fecha del comprobante, tipo (clase), letra, punto de venta, número y, al final, el id (único). La página que sigue se pide con la clave del último comprobante visto (no con una posición): cargar un comprobante en el medio no salta ni repite ninguno.
 */

export type EstadoDeFiltro = "CARGADO" | "ANULADO";
export type FiltroDeLaLista = Readonly<{
  /** La UNA sucursal en la que se mira (ya validada contra el alcance). */
  sucursalId: string;
  /** `CARGADO` = todo lo que no está anulado; `ANULADO`. Sin estado, todos. */
  estado?: EstadoDeFiltro | undefined;
  puntoId?: string | undefined;
  /** `YYYY-MM-DD`, inclusive; la fecha del comprobante. */
  desde?: string | undefined;
  hasta?: string | undefined;
  /** El sentido del orden total: ascendente (por omisión, como el Excel) o descendente (el más nuevo primero, el mismo orden invertido). */
  orden?: "ASCENDENTE" | "DESCENDENTE" | undefined;
}>;

/** Otro comprobante nombrado desde uno (el que lo reemplazó, el que reemplaza, la factura de una nota). */
export type ReferenciaAComprobante = Readonly<
  Record<"id" | "tipo", string> & Record<"puntoNumero" | "numero", number>
>;

/** El comprobante que otro reemplaza (al corregirlo): con por qué, quién y cuándo se lo anuló, que es la corrección que cuenta la historia del nuevo. */
export type ComprobanteReemplazado = ReferenciaAComprobante &
  Readonly<{
    motivoDeAnulacion: string | null;
    anuladoPor: string | null;
    anuladoEn: Date | null;
  }>;

export type FilaDeLaListaDeComprobantes = Readonly<{
  id: string;
  tipo: string;
  clase: string;
  puntoNumero: number;
  numero: number;
  fecha: string;
  /** El total tal como se guardó (decimal exacto, positivo). */
  total: string;
  clienteId: string | null;
  clienteNombre: string | null;
  receptorNombre: string | null;
  /** El documento del receptor tal como se cargó (`null` = consumidor final sin identificar). */
  receptorDocumento: string | null;
  sucursalId: string;
  estado: "PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO";
  /** Solo de un comprobante anulado. */
  motivoDeAnulacion: string | null;
  /** El que lo reemplazó (si se corrigió). */
  reemplazadaPor: ReferenciaAComprobante | null;
  /** La factura sobre la que está una nota. */
  sobreLaFactura: ReferenciaAComprobante | null;
  /** Una factura registrada sin ningún cobro de caja vinculado (la marca de la lista). */
  sinCobroVinculado: boolean;
}>;

export type LineaDelDetalle = Readonly<{
  numero: number;
  conceptoId: string;
  concepto: string;
  alicuota: string;
  neto: string;
  iva: string;
}>;

export type NotaSobreLaFactura = Readonly<{
  id: string;
  tipo: string;
  clase: string;
  puntoNumero: number;
  numero: number;
  fecha: string;
  total: string;
  estado: "PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO";
}>;

export type DetalleDeComprobante = FilaDeLaListaDeComprobantes &
  Readonly<{
    version: number;
    puntoId: string;
    fechaDeServicioDesde: string | null;
    fechaDeServicioHasta: string | null;
    fechaDeVencimientoDePago: string | null;
    netoGravado: string | null;
    noGravado: string | null;
    exento: string | null;
    iva: string | null;
    moneda: string;
    /** El medio de pago como quedó guardado (`null` si no tiene): su tipo y su nombre (el nombre es `null` si el medio no lo tiene: la pantalla usa el del tipo). */
    medioDePago: Readonly<{ id: string; tipo: string; nombre: string | null }> | null;
    aCuenta: boolean;
    referencia: string | null;
    cae: string | null;
    caeVencimiento: string | null;
    origen: "MANUAL" | "ARCA";
    lineas: readonly LineaDelDetalle[];
    notas: readonly NotaSobreLaFactura[];
    /** La historia: quién y cuándo lo cargó, lo completó o lo anuló (y por qué), y el comprobante que reemplaza. */
    registradoPor: string;
    registradoEn: Date;
    completadoPor: string | null;
    completadoEn: Date | null;
    anuladoPor: string | null;
    anuladoEn: Date | null;
    reemplazaA: ComprobanteReemplazado | null;
  }>;

export interface LecturasDeComprobantes {
  /**
   * Hasta `limite` filas en el orden de la lista, después de `despuesDe` (el id del último visto). `null` si `despuesDe` no es un comprobante de ESA sucursal de la empresa (un cursor ajeno o inventado
   * no devuelve filas de nadie: se rechaza).
   */
  lista(
    empresa: EmpresaId,
    filtro: FiltroDeLaLista,
    despuesDe: string | null,
    limite: number,
  ): Promise<readonly FilaDeLaListaDeComprobantes[] | null>;
  /** Un comprobante con todo lo que se muestra, solo si es de la empresa y de una sucursal del `alcance` (si no, `null`: «no existe»). Una lista de sucursales vacía no ve nada. */
  detalle(
    empresa: EmpresaId,
    alcance: readonly string[],
    comprobanteId: string,
  ): Promise<DetalleDeComprobante | null>;
}

type Estado = FilaDeLaListaDeComprobantes["estado"];

type FilaSql = {
  id: string;
  tipo: string;
  clase: string;
  punto_numero: number;
  numero: number;
  fecha: string;
  total: string;
  cliente_id: string | null;
  cliente_nombre: string | null;
  receptor_nombre: string | null;
  receptor_documento: string | null;
  sucursal_id: string;
  estado: Estado;
  motivo_de_anulacion: string | null;
  reemp_id: string | null;
  reemp_tipo: string | null;
  reemp_punto: number | null;
  reemp_numero: number | null;
  fac_id: string | null;
  fac_tipo: string | null;
  fac_punto: number | null;
  fac_numero: number | null;
  sin_cobro_vinculado: boolean;
};

const referencia = (
  id: string | null,
  tipo: string | null,
  puntoNumero: number | null,
  numero: number | null,
): ReferenciaAComprobante | null =>
  id === null || tipo === null || puntoNumero === null || numero === null
    ? null
    : { id, tipo, puntoNumero, numero };

const aFila = (f: FilaSql): FilaDeLaListaDeComprobantes => ({
  id: f.id,
  tipo: f.tipo,
  clase: f.clase,
  puntoNumero: f.punto_numero,
  numero: f.numero,
  fecha: f.fecha,
  total: f.total,
  clienteId: f.cliente_id,
  clienteNombre: f.cliente_nombre,
  receptorNombre: f.receptor_nombre,
  receptorDocumento: f.receptor_documento,
  sucursalId: f.sucursal_id,
  estado: f.estado,
  motivoDeAnulacion: f.estado === "ANULADO" ? f.motivo_de_anulacion : null,
  reemplazadaPor: referencia(f.reemp_id, f.reemp_tipo, f.reemp_punto, f.reemp_numero),
  sobreLaFactura: referencia(f.fac_id, f.fac_tipo, f.fac_punto, f.fac_numero),
  sinCobroVinculado: f.sin_cobro_vinculado,
});

/**
 * Las columnas del orden de la lista, en orden: la fecha, la clase (factura, nota de débito, nota de crédito, tique), la letra del tipo (el tique no lleva), el punto de venta, el número y el id (único). `alias` es el del
 * comprobante y `punto` el de su punto de venta.
 */
const columnasDelOrden = (alias: string, punto: string) => [
  sql`${sql.ref(`${alias}.fecha_del_comprobante`)}`,
  sql`CASE ${sql.ref(`${alias}.clase`)} WHEN 'FACTURA' THEN 1 WHEN 'NOTA_DE_DEBITO' THEN 2 WHEN 'NOTA_DE_CREDITO' THEN 3 WHEN 'TIQUE' THEN 4 ELSE 9 END`,
  sql`(CASE WHEN ${sql.ref(`${alias}.tipo`)} = 'TIQUE' THEN '' ELSE right(${sql.ref(`${alias}.tipo`)}, 1) END COLLATE "C")`,
  sql`${sql.ref(`${punto}.numero`)}`,
  sql`${sql.ref(`${alias}.numero`)}`,
  sql`${sql.ref(`${alias}.id`)}`,
];
const columnasDeOrden = (alias: string, punto: string) => sql.join(columnasDelOrden(alias, punto));
const claveDeOrden = (alias: string, punto: string) => sql`(${columnasDeOrden(alias, punto)})`;
/** `ORDER BY` con el mismo orden total en el sentido pedido. */
const ordenarPor = (alias: string, punto: string, descendente: boolean) =>
  sql.join(
    columnasDelOrden(alias, punto).map((c) => (descendente ? sql`${c} DESC` : sql`${c} ASC`)),
  );

/** Las columnas y los cruces que comparten la lista y el detalle (el comprobante, su punto, el que lo reemplazó y la factura de una nota). */
const COLUMNAS = sql`
  c.id, c.tipo, c.clase, p.numero AS punto_numero, c.numero, c.fecha_del_comprobante::text AS fecha, c.total::text AS total,
  c.cliente_id, pc.nombre AS cliente_nombre, c.receptor_nombre, c.receptor_documento, c.sucursal_id, c.estado, c.motivo_de_anulacion,
  r.id AS reemp_id, r.tipo AS reemp_tipo, rp.numero AS reemp_punto, r.numero AS reemp_numero,
  f.id AS fac_id, f.tipo AS fac_tipo, fp.numero AS fac_punto, f.numero AS fac_numero,
  (c.clase = 'FACTURA' AND c.estado = 'REGISTRADO' AND ${SIN_COBRO_VINCULADO}) AS sin_cobro_vinculado`;
const CRUCES = sql`
  FROM comprobante_de_venta_cargado c
  JOIN punto_de_venta_externo p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_externo_id
  LEFT JOIN parte pc ON pc.empresa_id = c.empresa_id AND pc.id = c.cliente_id
  LEFT JOIN comprobante_de_venta_cargado r ON r.empresa_id = c.empresa_id AND r.reemplaza_a = c.id
  LEFT JOIN punto_de_venta_externo rp ON rp.empresa_id = r.empresa_id AND rp.id = r.punto_de_venta_externo_id
  LEFT JOIN comprobante_de_venta_cargado f ON f.empresa_id = c.empresa_id AND f.id = c.factura_asociada_id
  LEFT JOIN punto_de_venta_externo fp ON fp.empresa_id = f.empresa_id AND fp.id = f.punto_de_venta_externo_id`;

export function crearLecturasDeComprobantes(db: Kysely<VentaSinEmisionDb>): LecturasDeComprobantes {
  return {
    async lista(empresa, filtro, despuesDe, limite) {
      if (despuesDe !== null) {
        const { rows } = await sql<{ id: string }>`
          SELECT c.id FROM comprobante_de_venta_cargado c
           WHERE c.empresa_id = ${empresa} AND c.sucursal_id = ${filtro.sucursalId}::uuid AND c.id = ${despuesDe}::uuid`.execute(
          db,
        );
        if (rows.length === 0) return null;
      }
      const { rows } = await sql<FilaSql>`
        SELECT ${COLUMNAS}
        ${CRUCES}
         WHERE c.empresa_id = ${empresa} AND c.sucursal_id = ${filtro.sucursalId}::uuid
           ${filtro.estado === "CARGADO" ? sql`AND c.estado <> 'ANULADO'` : sql``}
           ${filtro.estado === "ANULADO" ? sql`AND c.estado = 'ANULADO'` : sql``}
           ${filtro.puntoId === undefined ? sql`` : sql`AND c.punto_de_venta_externo_id = ${filtro.puntoId}::uuid`}
           ${filtro.desde === undefined ? sql`` : sql`AND c.fecha_del_comprobante >= ${filtro.desde}::date`}
           ${filtro.hasta === undefined ? sql`` : sql`AND c.fecha_del_comprobante <= ${filtro.hasta}::date`}
           ${
             despuesDe === null
               ? sql``
               : sql`AND ${claveDeOrden("c", "p")} ${filtro.orden === "DESCENDENTE" ? sql`<` : sql`>`} (
                   SELECT ${columnasDeOrden("k", "kp")}
                     FROM comprobante_de_venta_cargado k
                     JOIN punto_de_venta_externo kp ON kp.empresa_id = k.empresa_id AND kp.id = k.punto_de_venta_externo_id
                    WHERE k.empresa_id = ${empresa} AND k.id = ${despuesDe}::uuid)`
           }
         ORDER BY ${ordenarPor("c", "p", filtro.orden === "DESCENDENTE")}
         LIMIT ${limite}`.execute(db);
      return rows.map(aFila);
    },

    async detalle(empresa, alcance, comprobanteId) {
      if (alcance.length === 0) return null;
      const { rows } = await sql<
        FilaSql & {
          version: number;
          punto_id: string;
          fecha_de_servicio_desde: string | null;
          fecha_de_servicio_hasta: string | null;
          fecha_de_vencimiento_de_pago: string | null;
          neto_gravado: string | null;
          no_gravado: string | null;
          exento: string | null;
          iva: string | null;
          moneda: string;
          medio_id: string | null;
          medio_tipo: string | null;
          medio_nombre: string | null;
          a_cuenta: boolean;
          referencia: string | null;
          cae: string | null;
          cae_vencimiento: string | null;
          origen: "MANUAL" | "ARCA";
          registrado_por: string;
          registrado_en: Date;
          completado_por: string | null;
          completado_en: Date | null;
          anulado_por: string | null;
          anulado_en: Date | null;
          rem_id: string | null;
          rem_tipo: string | null;
          rem_punto: number | null;
          rem_numero: number | null;
          rem_motivo: string | null;
          rem_anulado_por: string | null;
          rem_anulado_en: Date | null;
        }
      >`
        SELECT ${COLUMNAS},
               c.version, c.punto_de_venta_externo_id AS punto_id,
               c.fecha_de_servicio_desde::text AS fecha_de_servicio_desde,
               c.fecha_de_servicio_hasta::text AS fecha_de_servicio_hasta,
               c.fecha_de_vencimiento_de_pago::text AS fecha_de_vencimiento_de_pago,
               c.neto_gravado::text AS neto_gravado, c.no_gravado::text AS no_gravado, c.exento::text AS exento, c.iva::text AS iva,
               c.moneda, m.id AS medio_id, m.tipo AS medio_tipo, m.nombre AS medio_nombre,
               c.a_cuenta, c.referencia, c.cae, c.cae_vencimiento::text AS cae_vencimiento, c.origen,
               c.registrado_por, c.registrado_en, c.completado_por, c.completado_en, c.anulado_por, c.anulado_en,
               e.id AS rem_id, e.tipo AS rem_tipo, ep.numero AS rem_punto, e.numero AS rem_numero,
               e.motivo_de_anulacion AS rem_motivo, e.anulado_por AS rem_anulado_por, e.anulado_en AS rem_anulado_en
        ${CRUCES}
        LEFT JOIN medio_de_pago m ON m.empresa_id = c.empresa_id AND m.id = c.medio_de_pago_id
        LEFT JOIN comprobante_de_venta_cargado e ON e.empresa_id = c.empresa_id AND e.id = c.reemplaza_a
        LEFT JOIN punto_de_venta_externo ep ON ep.empresa_id = e.empresa_id AND ep.id = e.punto_de_venta_externo_id
         WHERE c.empresa_id = ${empresa} AND c.id = ${comprobanteId}::uuid
           AND c.sucursal_id = ANY(${[...alcance]}::uuid[])`.execute(db);
      const c = rows[0];
      if (c === undefined) return null;
      const lineas = await sql<{
        numero: number;
        concepto_id: string;
        concepto_nombre: string;
        alicuota: string;
        neto: string;
        iva: string;
      }>`
        SELECT numero, concepto_id, concepto_nombre, alicuota, neto::text AS neto, iva::text AS iva
          FROM linea_de_venta_cargada
         WHERE empresa_id = ${empresa} AND comprobante_id = ${comprobanteId}::uuid
         ORDER BY numero`.execute(db);
      const notas = await sql<{
        id: string;
        tipo: string;
        clase: string;
        punto_numero: number;
        numero: number;
        fecha: string;
        total: string;
        estado: Estado;
      }>`
        SELECT n.id, n.tipo, n.clase, np.numero AS punto_numero, n.numero, n.fecha_del_comprobante::text AS fecha,
               n.total::text AS total, n.estado
          FROM comprobante_de_venta_cargado n
          JOIN punto_de_venta_externo np ON np.empresa_id = n.empresa_id AND np.id = n.punto_de_venta_externo_id
         WHERE n.empresa_id = ${empresa} AND n.factura_asociada_id = ${comprobanteId}::uuid
         ORDER BY ${ordenarPor("n", "np", false)}`.execute(db);
      return {
        ...aFila(c),
        version: c.version,
        puntoId: c.punto_id,
        fechaDeServicioDesde: c.fecha_de_servicio_desde,
        fechaDeServicioHasta: c.fecha_de_servicio_hasta,
        fechaDeVencimientoDePago: c.fecha_de_vencimiento_de_pago,
        netoGravado: c.neto_gravado,
        noGravado: c.no_gravado,
        exento: c.exento,
        iva: c.iva,
        moneda: c.moneda,
        medioDePago:
          c.medio_id === null || c.medio_tipo === null
            ? null
            : { id: c.medio_id, tipo: c.medio_tipo, nombre: c.medio_nombre },
        aCuenta: c.a_cuenta,
        referencia: c.referencia,
        cae: c.cae,
        caeVencimiento: c.cae_vencimiento,
        origen: c.origen,
        lineas: lineas.rows.map((l) => ({
          numero: l.numero,
          conceptoId: l.concepto_id,
          concepto: l.concepto_nombre,
          alicuota: l.alicuota,
          neto: l.neto,
          iva: l.iva,
        })),
        notas: notas.rows.map((n) => ({
          id: n.id,
          tipo: n.tipo,
          clase: n.clase,
          puntoNumero: n.punto_numero,
          numero: n.numero,
          fecha: n.fecha,
          total: n.total,
          estado: n.estado,
        })),
        registradoPor: c.registrado_por,
        registradoEn: c.registrado_en,
        completadoPor: c.completado_por,
        completadoEn: c.completado_en,
        anuladoPor: c.anulado_por,
        anuladoEn: c.anulado_en,
        reemplazaA: (() => {
          const r = referencia(c.rem_id, c.rem_tipo, c.rem_punto, c.rem_numero);
          return r === null
            ? null
            : {
                ...r,
                motivoDeAnulacion: c.rem_motivo,
                anuladoPor: c.rem_anulado_por,
                anuladoEn: c.rem_anulado_en,
              };
        })(),
      };
    },
  };
}
