import { sql, type Kysely } from "kysely";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { esUuid } from "../dominio/identificadores";
import { ORIGEN_DEL_MOVIMIENTO_DE_DINERO } from "../dominio/movimiento-de-dinero";
import type { TipoDeMedio } from "../estados";
import type { CajaDb } from "./esquema";
import { DEVOLUCION_SIN_ANULAR } from "./hechos-de-un-cobro";

/** Un ingreso de dinero de una sesión tal como se lista para poder anularlo. `anulado`: sus cobros tienen su anulación espejo (se anulan todos o ninguno). */
export type IngresoDeLaSesion = Readonly<{
  id: string;
  importe: Importe;
  concepto: string | null;
  terceroNombre: string | null;
  anulado: boolean;
  registradoPor: string;
  registradoEn: Date;
  /** Lo devuelto hasta ahora (las devoluciones anuladas no cuentan); cero si no se devolvió nada. */
  devuelto: Importe;
  /** Con qué se cobró, en el orden de los cobros. */
  medios: readonly Readonly<{
    medioTipo: TipoDeMedio;
    medioNombre: string | null;
    cuentaNombre: string | null;
  }>[];
}>;

/** Lo que rotula el cobro de un ingreso: por qué se cobró y quién pagó (`null`: no se dijo). */
export type DatosDeUnIngreso = Readonly<{ concepto: string | null; quienPago: string | null }>;

export interface LecturasDeIngresos {
  /** El concepto y quién pagó de los ingresos cuyo id está en la lista (los ids que no son de un ingreso de la empresa no vuelven). Solo lectura. */
  datosDeIngresos(
    empresa: EmpresaId,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, DatosDeUnIngreso>>;
  /** Los ingresos de dinero de UNA sesión, del más reciente al más antiguo, hasta `limite`. Solo lectura, con la empresa en cada filtro. */
  ingresosDeLaSesion(
    empresa: EmpresaId,
    sesionId: string,
    limite: number,
  ): Promise<IngresoDeLaSesion[]>;
}

export function crearLecturasDeIngresos(db: Kysely<CajaDb>): LecturasDeIngresos {
  return {
    async datosDeIngresos(empresa, ids) {
      const validos = ids.filter(esUuid);
      if (validos.length === 0) return new Map();
      const { rows } = await sql<{
        id: string;
        concepto: string | null;
        tercero_nombre: string | null;
      }>`
        select d.id, d.concepto, d.tercero_nombre
          from movimiento_de_dinero d
         where d.empresa_id = ${empresa}::uuid and d.sentido = 'ENTRADA' and d.id = any(${validos}::uuid[])`.execute(
        db,
      );
      return new Map(
        rows.map((f) => [f.id, { concepto: f.concepto, quienPago: f.tercero_nombre }]),
      );
    },

    async ingresosDeLaSesion(empresa, sesionId, limite) {
      if (!esUuid(sesionId)) return [];
      const { rows: actos } = await sql<{
        id: string;
        importe: string;
        concepto: string | null;
        tercero_nombre: string | null;
        devuelto: string;
        registrado_por: string;
        registrado_en: Date;
      }>`
        select i.id, i.importe::text as importe, i.concepto, i.tercero_nombre, i.registrado_por, i.registrado_en,
               (select coalesce(sum(d.importe), 0)::numeric(18,2)::text from movimiento_de_dinero d
                 where d.empresa_id = i.empresa_id and d.devuelve_a = i.id and ${DEVOLUCION_SIN_ANULAR}) as devuelto
          from movimiento_de_dinero i
         where i.empresa_id = ${empresa}::uuid and i.sesion_id = ${sesionId}::uuid and i.sentido = 'ENTRADA'
         order by i.registrado_en desc, i.id desc
         limit ${limite}::integer`.execute(db);
      if (actos.length === 0) return [];
      const { rows: cobros } = await sql<{
        acto: string;
        medio_tipo: TipoDeMedio;
        medio_nombre: string | null;
        cuenta_nombre: string | null;
        anulado: boolean;
      }>`
        select co.origen_id as acto, md.tipo as medio_tipo, md.nombre as medio_nombre, cu.nombre as cuenta_nombre,
               exists (select 1 from movimiento_caja a where a.empresa_id = m.empresa_id and a.anula_a = m.id and a.clase = 'ANULACION') as anulado
          from cobro co
          join movimiento_caja m on m.id = co.movimiento_id and m.empresa_id = co.empresa_id
          join medio_de_pago md on md.id = m.medio_de_pago_id and md.empresa_id = m.empresa_id
          left join cuenta_de_cobro cu on cu.id = m.cuenta_de_cobro_id and cu.empresa_id = m.empresa_id
         where co.empresa_id = ${empresa}::uuid and co.origen_tipo = ${ORIGEN_DEL_MOVIMIENTO_DE_DINERO}
           and co.origen_id = any(${actos.map((a) => a.id)}::uuid[])
         order by co.origen_id, co.origen_orden`.execute(db);
      return actos.map((acto) => {
        const suyos = cobros.filter((c) => c.acto === acto.id);
        return {
          id: acto.id,
          importe: importeDesdeTexto(ARS, acto.importe),
          concepto: acto.concepto,
          terceroNombre: acto.tercero_nombre,
          anulado: suyos.some((c) => c.anulado),
          registradoPor: acto.registrado_por,
          registradoEn: acto.registrado_en,
          devuelto: importeDesdeTexto(ARS, acto.devuelto),
          medios: suyos.map((c) => ({
            medioTipo: c.medio_tipo,
            medioNombre: c.medio_nombre,
            cuentaNombre: c.cuenta_nombre,
          })),
        };
      });
    },
  };
}
