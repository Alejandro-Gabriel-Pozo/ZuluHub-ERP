import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type {
  GastoParaElInforme,
  RenglonDeGastoParaElInforme,
} from "../dominio/gasto-por-rubro/datos";
import { reglaDeRepartoDesde, type ImputacionPedida } from "../dominio/reparto-del-gasto";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * La lectura del informe «Gasto por rubro y sucursal» (Compras, GS-4). SOLO LEE `comprobante_de_proveedor`, `linea_de_comprobante`, `imputacion_de_comprobante`, `ajuste_de_imputacion`, `imputacion_de_ajuste` y
 * `rubro_de_gasto`; no hay tabla ni columna nuevas. Toda consulta filtra por la empresa. El alcance de sucursales NO se filtra acá: lo aplica el armado del informe sobre el reparto.
 *
 * Los gastos entran por UNA sola sentencia (renglones e imputación vigente adentro, como JSON): un gasto que se anula o se ajusta a mitad de la lectura no puede dejar sus renglones de un estado y su imputación de otro. El mes es el
 * de `periodo_del_gasto` (DEC-COM-280); si no tiene, el de `periodo` (el del IVA; el libro de IVA no mira el del gasto) o, el de la fecha del comprobante (último recurso, la fecha de negocio): la misma regla que el libro de IVA.
 */

export interface RepositorioDeGastoPorRubro {
  /** Los gastos NO anulados cuyo mes cae entre los dos (`AAAA-MM`, ambos incluidos), por id, hasta `limite`. */
  gastosDelRango(
    empresa: EmpresaId,
    rango: Readonly<{ mesDesde: string; mesHasta: string }>,
    limite: number,
  ): Promise<readonly GastoParaElInforme[]>;
  /** El nombre de esos rubros de gasto (los que no existen en la empresa no figuran). */
  nombresDeRubros(empresa: EmpresaId, ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

const MES = /^\d{4}-\d{2}$/;
const TAMANO_DE_TANDA_DE_RUBROS = 5000;

const comoRegistro = (valor: unknown, que: string): Record<string, unknown> => {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    throw new RangeError(`El gasto del informe trae ${que} con una forma inesperada`);
  }
  return valor as Record<string, unknown>;
};
const textoONulo = (valor: unknown, que: string): string | null => {
  if (valor === null) return null;
  if (typeof valor !== "string")
    throw new RangeError(`El gasto del informe trae ${que} que no es texto`);
  return valor;
};
const texto = (valor: unknown, que: string): string => {
  const t = textoONulo(valor, que);
  if (t === null) throw new RangeError(`El gasto del informe trae ${que} vacío`);
  return t;
};
const lista = (valor: unknown, que: string): readonly unknown[] => {
  if (!Array.isArray(valor))
    throw new RangeError(`El gasto del informe trae ${que} que no es una lista`);
  return valor as readonly unknown[];
};

const aRenglon = (crudo: unknown): RenglonDeGastoParaElInforme => {
  const r = comoRegistro(crudo, "un renglón");
  return {
    rubroId: textoONulo(r["rubro"], "el rubro de un renglón"),
    alicuota: textoONulo(r["alicuota"], "la alícuota de un renglón"),
    neto: texto(r["neto"], "el neto de un renglón"),
    iva: texto(r["iva"], "el IVA de un renglón"),
  };
};
const aImputacion = (crudo: unknown): ImputacionPedida => {
  const i = comoRegistro(crudo, "una imputación");
  return {
    sucursalId: textoONulo(i["sucursal"], "la sucursal de una imputación"),
    porcentaje: texto(i["porcentaje"], "el porcentaje de una imputación"),
  };
};

export function crearRepositorioDeGastoPorRubro(db: Kysely<ComprasDb>): RepositorioDeGastoPorRubro {
  return {
    async gastosDelRango(empresa, rango, limite) {
      if (!MES.test(rango.mesDesde) || !MES.test(rango.mesHasta)) {
        throw new RangeError("El rango del informe tiene que ser de meses AAAA-MM");
      }
      const desde = `${rango.mesDesde}-01`;
      const hasta = `${rango.mesHasta}-01`;
      const { rows } = await sql<{
        id: string;
        mes: string;
        iva_no_computable: string;
        renglones: unknown;
        imputaciones: unknown;
        regla: number;
      }>`
        select c.id,
               to_char(date_trunc('month', coalesce(c.periodo_del_gasto, c.periodo, c.fecha_del_comprobante, c.fecha_negocio)), 'YYYY-MM') as mes,
               (c.iva - c.credito_fiscal_computable)::text as iva_no_computable,
               coalesce((select jsonb_agg(jsonb_build_object('rubro', l.concepto_id, 'alicuota', l.alicuota, 'neto', l.neto_de_linea::text, 'iva', l.iva_de_linea::text) order by l.numero)
                           from linea_de_comprobante l
                          where l.empresa_id = c.empresa_id and l.comprobante_id = c.id), '[]'::jsonb) as renglones,
               case when exists (select 1 from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id)
                    then (select jsonb_agg(jsonb_build_object('sucursal', ia.sucursal_id, 'porcentaje', ia.porcentaje::text) order by ia.numero)
                            from imputacion_de_ajuste ia
                           where ia.empresa_id = c.empresa_id and ia.comprobante_id = c.id
                             and ia.ajuste_numero = (select max(a.numero) from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id))
                    else (select jsonb_agg(jsonb_build_object('sucursal', i.sucursal_id, 'porcentaje', i.porcentaje::text) order by i.numero)
                            from imputacion_de_comprobante i
                           where i.empresa_id = c.empresa_id and i.comprobante_id = c.id)
               end as imputaciones,
               coalesce((select a.regla_de_reparto from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id order by a.numero desc limit 1), c.regla_de_reparto) as regla
          from comprobante_de_proveedor c
         where c.empresa_id = ${empresa}::uuid and c.naturaleza = 'GASTO' and c.clase = 'FACTURA' and c.estado = 'REGISTRADO'
           and date_trunc('month', coalesce(c.periodo_del_gasto, c.periodo, c.fecha_del_comprobante, c.fecha_negocio))::date between ${desde}::date and ${hasta}::date
         order by c.id
         limit ${limite}::integer`.execute(db);
      return rows.map((f): GastoParaElInforme => ({
        id: f.id,
        mes: f.mes,
        ivaNoComputable: f.iva_no_computable,
        renglones: lista(f.renglones, "los renglones").map(aRenglon),
        imputaciones: lista(f.imputaciones ?? [], "la imputación").map(aImputacion),
        regla: reglaDeRepartoDesde(f.regla),
      }));
    },
    async nombresDeRubros(empresa, ids) {
      const validos = [...new Set(ids.filter(esUuid))];
      const nombres = new Map<string, string>();
      for (let i = 0; i < validos.length; i += TAMANO_DE_TANDA_DE_RUBROS) {
        const filas = await db
          .selectFrom("rubro_de_gasto")
          .select(["id", "nombre"])
          .where("empresa_id", "=", empresa)
          .where("id", "in", validos.slice(i, i + TAMANO_DE_TANDA_DE_RUBROS))
          .execute();
        for (const f of filas) nombres.set(f.id, f.nombre);
      }
      return nombres;
    },
  };
}
