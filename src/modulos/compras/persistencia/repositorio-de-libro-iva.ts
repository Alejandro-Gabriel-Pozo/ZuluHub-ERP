import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  esTipoDeComprobanteDeProveedor,
  TIPOS_DE_TRIBUTO,
  type TipoDeTributo,
} from "../dominio/comprobante";
import type {
  ClaseDeComprobanteDelLibro,
  ComprobanteParaElLibro,
} from "../dominio/libro-iva/datos";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * La lectura del Libro IVA Compras (PR-LIVA-1). SOLO LEE `comprobante_de_proveedor`, `importe_por_alicuota`, `tributo_de_comprobante` y `confirmacion_fiscal_de_comprobante` (0335). Toda consulta filtra por la
 * empresa. El alcance de sucursales NO se filtra acá: el libro es del CUIT de la empresa y quien lo pide tiene que tener alcance sobre TODAS (lo exige la consulta antes de leer).
 *
 * Qué comprobantes entran: los de clase FACTURA, NOTA_DE_DEBITO y NOTA_DE_CREDITO (los `SIN_COMPROBANTE` no) cuyo mes de período cae en el rango, MÁS los ya anulados cuya anulación cae en el rango
 * (el mes de la anulación, en hora de Argentina). Un comprobante anulado en otro mes aparece una vez por cada mes que toca. El mes de período es `periodo` o, si no tiene, el mes de la fecha del
 * comprobante (último recurso, la fecha de negocio): la misma regla que `mesDelComprobante` del dominio.
 */

/** Los meses del pedido, `AAAA-MM`, ambos incluidos. */
export type RangoDelLibro = Readonly<{ mesDesde: string; mesHasta: string }>;

export interface RepositorioDeLibroIva {
  /** Cuántas FILAS tendría el libro: los comprobantes del rango más las anulaciones del rango (un comprobante puede aportar las dos). */
  contar(empresa: EmpresaId, rango: RangoDelLibro): Promise<number>;
  /** Los comprobantes que aportan filas al rango, por id y de a `limite`, con sus importes por alícuota y sus tributos por tipo. */
  comprobantesDelRango(
    empresa: EmpresaId,
    rango: RangoDelLibro,
    despuesDe: string | null,
    limite: number,
  ): Promise<readonly ComprobanteParaElLibro[]>;
}

const CLASES_DEL_LIBRO: readonly ClaseDeComprobanteDelLibro[] = [
  "FACTURA",
  "NOTA_DE_DEBITO",
  "NOTA_DE_CREDITO",
];
const MES = /^\d{4}-\d{2}$/;

const esClaseDelLibro = (texto: string): texto is ClaseDeComprobanteDelLibro =>
  (CLASES_DEL_LIBRO as readonly string[]).includes(texto);
const esTipoDeTributo = (texto: string): texto is TipoDeTributo =>
  (TIPOS_DE_TRIBUTO as readonly string[]).includes(texto);

/** Los comprobantes del libro y sus dos banderas (¿en su mes? ¿anulación en el rango?). Una sola definición para contar y para leer. */
function comprobantesDelLibro(empresa: string, rango: RangoDelLibro) {
  if (!MES.test(rango.mesDesde) || !MES.test(rango.mesHasta)) {
    throw new RangeError("El rango del libro tiene que ser de meses AAAA-MM");
  }
  const desde = `${rango.mesDesde}-01`;
  const hasta = `${rango.mesHasta}-01`;
  return sql`
    select c.*,
           date_trunc('month', coalesce(c.periodo, c.fecha_del_comprobante, c.fecha_negocio))::date between ${desde}::date and ${hasta}::date as en_su_mes,
           (c.estado = 'ANULADO' and c.anulado_en is not null
             and date_trunc('month', c.anulado_en at time zone ${ZONA_DE_ARGENTINA})::date between ${desde}::date and ${hasta}::date) as anulado_en_el_rango,
           f.periodo as confirmacion_periodo, f.credito_fiscal as confirmacion_credito, f.confirmado_en as confirmacion_en,
           coalesce(f.credito_fiscal <> 0 and f.periodo between ${desde}::date and ${hasta}::date, false) as confirmado_en_el_rango
      from comprobante_de_proveedor c
      left join confirmacion_fiscal_de_comprobante f on f.empresa_id = c.empresa_id and f.comprobante_id = c.id
     where c.empresa_id = ${empresa}::uuid
       and c.clase in (${sql.join(CLASES_DEL_LIBRO.map((c) => sql.lit(c)))})
       and c.tipo is not null`;
}

export function crearRepositorioDeLibroIva(db: Kysely<ComprasDb>): RepositorioDeLibroIva {
  return {
    async contar(empresa, rango) {
      const { rows } = await sql<{ filas: number }>`
        with c as (${comprobantesDelLibro(empresa, rango)})
        select (count(*) filter (where en_su_mes) + count(*) filter (where anulado_en_el_rango)
                 + count(*) filter (where confirmado_en_el_rango))::int as filas
          from c`.execute(db);
      return rows[0]?.filas ?? 0;
    },
    async comprobantesDelRango(empresa, rango, despuesDe, limite) {
      if (despuesDe !== null && !esUuid(despuesDe)) return [];
      const siguientes = despuesDe === null ? sql`true` : sql`id > ${despuesDe}::uuid`;
      const { rows } = await sql<{
        id: string;
        clase: string;
        tipo: string;
        punto_de_venta: number | null;
        numero: number | null;
        fecha_del_comprobante: string | null;
        fecha_negocio: string;
        periodo: string | null;
        naturaleza: string;
        proveedor_cuit: string | null;
        proveedor_razon_social: string;
        neto_gravado: string;
        no_gravado: string;
        exento: string;
        iva: string;
        tributos_total: string;
        credito_fiscal_computable: string;
        total_calculado: string;
        estado: string;
        anulado_en: Date | null;
        motivo_de_anulacion: string | null;
        confirmacion_periodo: string | null;
        confirmacion_credito: string | null;
        confirmacion_en: Date | null;
      }>`
        with c as (${comprobantesDelLibro(empresa, rango)})
        select id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante::text as fecha_del_comprobante, fecha_negocio::text as fecha_negocio,
               periodo::text as periodo, naturaleza, proveedor_cuit, proveedor_razon_social, neto_gravado::text as neto_gravado, no_gravado::text as no_gravado,
               exento::text as exento, iva::text as iva, tributos_total::text as tributos_total, credito_fiscal_computable::text as credito_fiscal_computable,
               total_calculado::text as total_calculado, estado, anulado_en, motivo_de_anulacion,
               confirmacion_periodo::text as confirmacion_periodo, confirmacion_credito::text as confirmacion_credito, confirmacion_en
          from c
         where (en_su_mes or anulado_en_el_rango or confirmado_en_el_rango) and ${siguientes}
         order by id
         limit ${limite}::integer`.execute(db);
      if (rows.length === 0) return [];
      const ids = rows.map((f) => f.id);
      const alicuotas = await db
        .selectFrom("importe_por_alicuota")
        .select([
          "comprobante_id",
          "alicuota",
          sql<string>`neto::text`.as("neto"),
          sql<string>`iva::text`.as("iva"),
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "in", ids)
        .execute();
      const tributos = await db
        .selectFrom("tributo_de_comprobante")
        .select(["comprobante_id", "tipo", sql<string>`importe::text`.as("importe")])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "in", ids)
        .execute();
      return rows.map((f): ComprobanteParaElLibro => {
        if (!esClaseDelLibro(f.clase) || !esTipoDeComprobanteDeProveedor(f.tipo)) {
          throw new RangeError(
            `Un comprobante del libro trae una clase o un tipo desconocido: ${f.id}`,
          );
        }
        if (f.naturaleza !== "MERCADERIA" && f.naturaleza !== "GASTO") {
          throw new RangeError(`Un comprobante del libro trae una naturaleza desconocida: ${f.id}`);
        }
        if (f.estado !== "REGISTRADO" && f.estado !== "ANULADO") {
          throw new RangeError(`Un comprobante del libro trae un estado desconocido: ${f.id}`);
        }
        return {
          id: f.id,
          clase: f.clase,
          tipo: f.tipo,
          puntoDeVenta: f.punto_de_venta,
          numero: f.numero,
          fechaDelComprobante: f.fecha_del_comprobante,
          fechaDeNegocio: f.fecha_negocio,
          periodo: f.periodo,
          naturaleza: f.naturaleza,
          proveedorCuit: f.proveedor_cuit,
          proveedorRazonSocial: f.proveedor_razon_social,
          importesPorAlicuota: alicuotas
            .filter((a) => a.comprobante_id === f.id)
            .map((a) => ({ alicuota: a.alicuota, neto: a.neto, iva: a.iva })),
          netoGravado: f.neto_gravado,
          noGravado: f.no_gravado,
          exento: f.exento,
          iva: f.iva,
          tributos: tributos
            .filter((t) => t.comprobante_id === f.id)
            .map((t) => {
              if (!esTipoDeTributo(t.tipo)) {
                throw new RangeError(`Un tributo del libro trae un tipo desconocido: ${f.id}`);
              }
              return { tipo: t.tipo, importe: t.importe };
            }),
          tributosTotal: f.tributos_total,
          creditoFiscalComputable: f.credito_fiscal_computable,
          totalCalculado: f.total_calculado,
          estado: f.estado,
          anuladoEn: f.anulado_en,
          motivoDeAnulacion: f.motivo_de_anulacion,
          confirmacion:
            f.confirmacion_periodo === null ||
            f.confirmacion_credito === null ||
            f.confirmacion_en === null
              ? null
              : {
                  periodo: f.confirmacion_periodo,
                  creditoFiscal: f.confirmacion_credito,
                  confirmadoEn: f.confirmacion_en,
                },
        };
      });
    },
  };
}
