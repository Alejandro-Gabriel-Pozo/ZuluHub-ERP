import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { BaseDeComparacion } from "../dominio/cobertura-de-diferencias";
import { comprobanteConSucursalEnElAlcance } from "./alcance-de-comprobantes";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/** El documento que cubre una diferencia: un comprobante de proveedor (nota de crédito, nota de débito o factura complementaria) o UNA LÍNEA de una devolución confirmada. */
export type ReferenciaDeDocumento =
  | Readonly<{ tipo: "COMPROBANTE"; comprobanteId: string }>
  | Readonly<{ tipo: "DEVOLUCION"; devolucionId: string; linea: number }>;

/** Las diezmilésimas exactas de una cantidad `numeric(18,4)` leída como texto («12.3400» → 123400). */
export const diezmilesimas = (texto: string): bigint => BigInt(texto.replace(".", ""));

/** Qué se busca para vincular a una diferencia: el proveedor y la factura de origen (de la diferencia), la clase que corresponde a lo pedido y, para una devolución, la línea de la diferencia. */
export type PedidoDeCandidatos = Readonly<{
  proveedorId: string;
  comprobanteDeOrigen: string;
  /** `null` para una devolución. */
  clase: "NOTA_DE_CREDITO" | "NOTA_DE_DEBITO" | "FACTURA" | null;
  /** Solo para una devolución: la diferencia (su conciliación y línea fijan el artículo). */
  diferenciaId: string | null;
  sucursales: readonly string[] | "TODAS";
  personaId: string | null;
  limite: number;
}>;

/** Un comprobante candidato con lo que ya cubrió (si ya tiene cobertura): el importe que le queda lo calcula quien lo pide, con la base de la diferencia. */
export type ComprobanteCandidato = Readonly<{
  comprobanteId: string;
  clase: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fecha: string | null;
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  baseDeLaCobertura: BaseDeComparacion | null;
  capacidad: bigint | null;
  cubierto: bigint | null;
}>;

/** Una línea de devolución candidata con la cantidad que le queda por cubrir (diezmilésimas de la unidad de stock). */
export type LineaDeDevolucionCandidata = Readonly<{
  devolucionId: string;
  numeroDeDevolucion: number;
  linea: number;
  fechaNegocio: string;
  cantidadQueQueda: bigint;
}>;

/** Lo que el selector de «Vincular» busca (lecturas puras, sin cerraduras): lo que la base aceptaría vincular hoy. */
export interface BuscadorDeCandidatos {
  /**
   * ¿El documento está dentro del alcance de sucursal de quien pide? Un comprobante cuenta si tiene sucursal derivable (por sus recepciones o conciliaciones) en el alcance; uno SIN sucursal solo lo ve quien tiene
   * alcance sobre TODAS. Una devolución, si es de una sucursal del alcance. Una lista vacía no alcanza a nada. Solo lee.
   */
  documentoEnElAlcance(
    empresa: EmpresaId,
    referencia: ReferenciaDeDocumento,
    sucursales: readonly string[] | "TODAS",
  ): Promise<boolean>;
  /** Los comprobantes vigentes de mercadería del proveedor, de esa clase, distintos de la factura de origen y dentro del alcance de quien pide (lo que la base aceptaría vincular, sin tomar cerraduras). Solo lee. */
  comprobantesCandidatos(
    empresa: EmpresaId,
    pedido: PedidoDeCandidatos,
  ): Promise<readonly ComprobanteCandidato[]>;
  /** Las líneas de devoluciones confirmadas del proveedor, del artículo de la diferencia, dentro del alcance de sucursal de quien pide y con cantidad por cubrir. Solo lee. */
  devolucionesCandidatas(
    empresa: EmpresaId,
    pedido: PedidoDeCandidatos,
  ): Promise<readonly LineaDeDevolucionCandidata[]>;
}

export function crearBuscadorDeCandidatos(db: Kysely<ComprasDb>): BuscadorDeCandidatos {
  return {
    async documentoEnElAlcance(empresa, referencia, sucursales) {
      if (sucursales !== "TODAS" && sucursales.length === 0) return false;
      if (referencia.tipo === "COMPROBANTE") {
        if (!esUuid(referencia.comprobanteId)) return false;
        const fila = await db
          .selectFrom("comprobante_de_proveedor as c")
          .select("c.id")
          .where("c.empresa_id", "=", empresa)
          .where("c.id", "=", referencia.comprobanteId)
          .where(
            sucursales === "TODAS"
              ? sql<boolean>`true`
              : comprobanteConSucursalEnElAlcance(sucursales),
          )
          .executeTakeFirst();
        return fila !== undefined;
      }
      if (!esUuid(referencia.devolucionId)) return false;
      const fila = await db
        .selectFrom("devolucion_a_proveedor as d")
        .select("d.id")
        .where("d.empresa_id", "=", empresa)
        .where("d.id", "=", referencia.devolucionId)
        .where(
          sucursales === "TODAS"
            ? sql<boolean>`true`
            : sql<boolean>`d.sucursal_id = any(${[...sucursales]}::uuid[])`,
        )
        .executeTakeFirst();
      return fila !== undefined;
    },
    async comprobantesCandidatos(empresa, pedido) {
      if (
        pedido.clase === null ||
        !esUuid(pedido.proveedorId) ||
        !esUuid(pedido.comprobanteDeOrigen)
      )
        return [];
      const filas = await db
        .selectFrom("comprobante_de_proveedor as c")
        .leftJoin("cobertura_de_documento as cov", (j) =>
          j.onRef("cov.empresa_id", "=", "c.empresa_id").onRef("cov.comprobante_id", "=", "c.id"),
        )
        .select([
          "c.id",
          "c.clase",
          "c.tipo",
          "c.punto_de_venta",
          "c.numero",
          sql<string | null>`c.fecha_del_comprobante::text`.as("fecha"),
          sql<string>`c.neto_gravado::text`.as("neto_gravado"),
          sql<string>`c.no_gravado::text`.as("no_gravado"),
          sql<string>`c.exento::text`.as("exento"),
          sql<string>`c.iva::text`.as("iva"),
          "cov.base_de_comparacion",
          sql<string | null>`cov.capacidad_en_centavos::text`.as("capacidad"),
          sql<string | null>`cov.cubierto_en_centavos::text`.as("cubierto"),
        ])
        .where("c.empresa_id", "=", empresa)
        .where("c.proveedor_id", "=", pedido.proveedorId)
        .where("c.estado", "=", "REGISTRADO")
        .where("c.naturaleza", "=", "MERCADERIA")
        .where("c.clase", "=", pedido.clase)
        .where("c.id", "<>", pedido.comprobanteDeOrigen)
        .where(
          pedido.sucursales === "TODAS"
            ? sql<boolean>`true`
            : comprobanteConSucursalEnElAlcance(pedido.sucursales),
        )
        .orderBy("c.registrado_en", "desc")
        .orderBy("c.id", "desc")
        .limit(pedido.limite)
        .execute();
      return filas.map((f) => ({
        comprobanteId: f.id,
        clase: f.clase,
        tipo: f.tipo,
        puntoDeVenta: f.punto_de_venta,
        numero: f.numero,
        fecha: f.fecha,
        netoGravado: f.neto_gravado,
        noGravado: f.no_gravado,
        exento: f.exento,
        iva: f.iva,
        baseDeLaCobertura: f.base_de_comparacion as BaseDeComparacion | null,
        capacidad: f.capacidad === null ? null : BigInt(f.capacidad),
        cubierto: f.cubierto === null ? null : BigInt(f.cubierto),
      }));
    },
    async devolucionesCandidatas(empresa, pedido) {
      if (
        pedido.diferenciaId === null ||
        !esUuid(pedido.diferenciaId) ||
        !esUuid(pedido.proveedorId) ||
        (pedido.sucursales !== "TODAS" && pedido.sucursales.length === 0)
      ) {
        return [];
      }
      const sucursales =
        pedido.sucursales === "TODAS"
          ? sql<boolean>`true`
          : sql<boolean>`d.sucursal_id = any(${[...pedido.sucursales]}::uuid[])`;
      // El artículo es el MISMO que valida la base al vincular (la línea recibida contra la que se concilió la línea facturada de la diferencia).
      const { rows } = await sql<{
        devolucion_id: string;
        numero: number;
        linea: number;
        fecha_negocio: string;
        cantidad: string;
        capacidad: string | null;
        cubierta: string | null;
      }>`
        select d.id as devolucion_id, d.numero, l.numero as linea, d.fecha_negocio::text as fecha_negocio,
               l.cantidad::text as cantidad, cov.capacidad_de_cantidad::text as capacidad, cov.cubierta_de_cantidad::text as cubierta
          from devolucion_a_proveedor d
          join linea_de_devolucion l on l.empresa_id = d.empresa_id and l.devolucion_id = d.id
          left join cobertura_de_documento cov on cov.empresa_id = l.empresa_id and cov.devolucion_id = l.devolucion_id and cov.linea_de_devolucion = l.numero
         where d.empresa_id = ${empresa} and d.proveedor_id = ${pedido.proveedorId} and d.estado = 'CONFIRMADA'
           and ${sucursales}
           and exists (
             select 1 from diferencia_de_compra x
               join asignacion_de_conciliacion a on a.empresa_id = x.empresa_id and a.conciliacion_id = x.conciliacion_id
                and a.acto = 'CONCILIACION' and a.comprobante_id = x.comprobante_id and a.linea_de_comprobante = x.linea_de_comprobante
               join linea_de_recepcion lr on lr.empresa_id = a.empresa_id and lr.recepcion_id = a.recepcion_id and lr.numero = a.linea_de_recepcion
               join articulo_de_stock ar on ar.empresa_id = lr.empresa_id and ar.producto_id = lr.producto_id
              where x.empresa_id = d.empresa_id and x.id = ${pedido.diferenciaId} and ar.id = l.articulo_id)
         order by d.registrado_en desc, d.id desc, l.numero
         limit ${pedido.limite}`.execute(db);
      return rows.flatMap((r) => {
        const total = diezmilesimas(r.capacidad ?? r.cantidad);
        const queda = total - (r.cubierta === null ? 0n : diezmilesimas(r.cubierta));
        return queda > 0n
          ? [
              {
                devolucionId: r.devolucion_id,
                numeroDeDevolucion: r.numero,
                linea: r.linea,
                fechaNegocio: r.fecha_negocio,
                cantidadQueQueda: queda,
              },
            ]
          : [];
      });
    },
  };
}
