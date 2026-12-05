import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import {
  esTipoDeRetencion,
  type DatosDelCertificado,
  type TipoDeRetencion,
} from "../dominio/retencion";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";
import {
  COLUMNAS_DE_RETENCION,
  COLUMNAS_DEL_PAGO,
  aPago,
  aRetencion,
  type PagoACuentaGuardado,
  type RetencionGuardada,
} from "./repositorio-de-pagos-a-cuenta";

/** Una retención con el pago al que pertenece, para operar sobre ella por su id. */
export type RetencionConPago = Readonly<{ retencion: RetencionGuardada; pagoAnulado: boolean }>;

/** Lo que muestra «pagos de un proveedor»: el pago con su estado y quién y por qué lo anuló. */
export type PagoDeUnProveedor = Readonly<{
  pago: PagoACuentaGuardado;
  anulado: boolean;
  motivoDeAnulacion: string | null;
}>;

/** Una retención vigente con datos incompletos, con sus datos VIGENTES (los de su última versión). */
export type RetencionIncompleta = Readonly<{
  retencionId: string;
  pagoId: string;
  proveedorId: string;
  fechaDePago: string;
  tipo: TipoDeRetencion;
  descripcion: string | null;
  importe: string;
  /** La versión de los datos vigentes (0 = los de la fila original): es lo que manda quien completa, para no pisar lo que otra persona completó antes. */
  versionDeLosDatos: number;
  datos: DatosDelCertificado;
}>;
export type ResumenDeRetenciones = Readonly<{ total: number; incompletas: number; suma: string }>;

/**
 * Las retenciones y sus datos (0133, Compras CP-2a-2) y las lecturas del pago a cuenta: operar una retención por su id, sus versiones de datos (solo inserción), los pagos de un proveedor y el listado de retenciones con
 * datos incompletos. Su propio archivo para que el repositorio del pago no pase el tope de líneas.
 */
export interface RepositorioDeRetenciones {
  /** Una retención por su id (original, no un espejo), con el estado de su pago; `null` si no existe o es de otra empresa. */
  retencionPorId(empresa: EmpresaId, id: string): Promise<RetencionConPago | null>;
  /** El espejo de UNA retención (sin anular su pago): una sola vez, la única de la base lo impone. */
  anularRetencion(
    empresa: EmpresaId,
    retencion: RetencionGuardada,
    espejo: Readonly<{ por: PersonaId; motivo: string }>,
  ): Promise<string>;
  /** Los datos vigentes de una retención: los de su última versión y su número (0 = los de la fila original). */
  datosVigentesDe(
    empresa: EmpresaId,
    retencionId: string,
  ): Promise<Readonly<{ version: number; datos: DatosDelCertificado }>>;
  /** La versión de datos que ya se guardó con esa clave de idempotencia, o `null`. */
  versionPorClave(
    empresa: EmpresaId,
    clave: string,
  ): Promise<Readonly<{ retencionId: string; numero: number; huella: string }> | null>;
  insertarVersion(
    empresa: EmpresaId,
    version: Readonly<{
      retencionId: string;
      numero: number;
      datos: DatosDelCertificado;
      motivo: string | null;
      clave: string;
      huella: string;
      por: PersonaId;
    }>,
  ): Promise<void>;
  /** Los pagos a cuenta y anticipos de un proveedor (no los espejos), del más nuevo al más viejo, con su estado. */
  pagosDeUnProveedor(
    empresa: EmpresaId,
    proveedorId: string,
    limite: number,
  ): Promise<readonly PagoDeUnProveedor[]>;
  /** Los proveedores de la empresa que tienen algún anticipo vigente. */
  proveedoresConAnticipos(empresa: EmpresaId): Promise<readonly string[]>;
  /** Las retenciones vigentes con datos incompletos de ese período (fecha del pago), por fecha, proveedor e id, a partir del cursor. */
  retencionesIncompletas(
    empresa: EmpresaId,
    filtro: Readonly<{
      desde: string;
      hasta: string;
      despuesDe: Readonly<{ fechaDePago: string; proveedorId: string; id: string }> | null;
      limite: number;
    }>,
  ): Promise<readonly RetencionIncompleta[]>;
  /** Cuántas retenciones vigentes hay en el período, cuántas están incompletas y cuánto suman estas. */
  resumenDeRetenciones(
    empresa: EmpresaId,
    desde: string,
    hasta: string,
  ): Promise<ResumenDeRetenciones>;
}

/** Las columnas de la retención con sus datos VIGENTES: los de la última versión si la hay, y si no los de la fila original. */
const RETENCIONES_VIGENTES_CON_DATOS = (empresa: EmpresaId, desde: string, hasta: string) => sql`
  select r.id, r.pago_id, p.proveedor_id, p.fecha_de_pago::text as fecha_de_pago, r.tipo, r.descripcion, r.importe::text as importe,
         coalesce(v.numero, 0) as version_de_los_datos,
         case when v.numero is null then r.numero_de_certificado else v.numero_de_certificado end as numero_de_certificado,
         case when v.numero is null then r.fecha_del_certificado::text else v.fecha_del_certificado::text end as fecha_del_certificado,
         case when v.numero is null then r.regimen_o_codigo else v.regimen_o_codigo end as regimen_o_codigo,
         case when v.numero is null then r.base::text else v.base::text end as base,
         case when v.numero is null then r.alicuota::text else v.alicuota::text end as alicuota,
         case when v.numero is null then r.referencia else v.referencia end as referencia
    from retencion_de_pago r
    join pago_a_proveedor p on p.id = r.pago_id and p.empresa_id = r.empresa_id
    left join lateral (
      select d.* from dato_de_retencion d where d.empresa_id = r.empresa_id and d.retencion_id = r.id order by d.numero desc limit 1
    ) v on true
   where r.empresa_id = ${empresa} and r.anula_a is null
     and not exists (select 1 from retencion_de_pago e where e.empresa_id = r.empresa_id and e.anula_a = r.id)
     and not exists (select 1 from pago_a_proveedor e where e.empresa_id = r.empresa_id and e.anula_a = r.pago_id)
     and p.fecha_de_pago between ${desde}::date and ${hasta}::date`;

const FALTA_ALGUNO = sql`(numero_de_certificado is null or fecha_del_certificado is null or regimen_o_codigo is null or base is null or alicuota is null)`;

export function crearRepositorioDeRetenciones(db: Kysely<ComprasDb>): RepositorioDeRetenciones {
  return {
    async retencionPorId(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("retencion_de_pago as r")
        .select(COLUMNAS_DE_RETENCION)
        .where("r.empresa_id", "=", empresa)
        .where("r.id", "=", id)
        .where("r.anula_a", "is", null)
        .executeTakeFirst();
      if (fila === undefined) return null;
      const espejo = await db
        .selectFrom("retencion_de_pago")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("anula_a", "=", id)
        .executeTakeFirst();
      const pagoAnulado = (await espejoDelPago(db, empresa, fila.pago_id)) !== null;
      return { retencion: aRetencion(fila, espejo !== undefined), pagoAnulado };
    },
    async anularRetencion(empresa, retencion, espejo) {
      const fila = await db
        .insertInto("retencion_de_pago")
        .values({
          empresa_id: empresa,
          pago_id: retencion.pagoId,
          numero: retencion.numero,
          tipo: retencion.tipo,
          descripcion: retencion.descripcion,
          importe: retencion.importe,
          numero_de_certificado: null,
          fecha_del_certificado: null,
          regimen_o_codigo: null,
          base: null,
          alicuota: null,
          referencia: null,
          anula_a: retencion.id,
          motivo_de_anulacion: espejo.motivo,
          registrado_por: espejo.por,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
    async datosVigentesDe(empresa, retencionId) {
      const ultima = await db
        .selectFrom("dato_de_retencion as d")
        .select([
          "d.numero as numero",
          "d.numero_de_certificado as numero_de_certificado",
          "d.regimen_o_codigo as regimen_o_codigo",
          "d.referencia as referencia",
          sql<string | null>`d.fecha_del_certificado::text`.as("fecha_del_certificado"),
          sql<string | null>`d.base::text`.as("base"),
          sql<string | null>`d.alicuota::text`.as("alicuota"),
        ])
        .where("d.empresa_id", "=", empresa)
        .where("d.retencion_id", "=", retencionId)
        .orderBy("d.numero", "desc")
        .limit(1)
        .executeTakeFirst();
      if (ultima !== undefined) {
        return {
          version: ultima.numero,
          datos: {
            numeroDeCertificado: ultima.numero_de_certificado,
            fechaDelCertificado: ultima.fecha_del_certificado,
            regimenOCodigo: ultima.regimen_o_codigo,
            base: ultima.base,
            alicuota: ultima.alicuota,
            referencia: ultima.referencia,
          },
        };
      }
      const original = await db
        .selectFrom("retencion_de_pago as r")
        .select(COLUMNAS_DE_RETENCION)
        .where("r.empresa_id", "=", empresa)
        .where("r.id", "=", retencionId)
        .executeTakeFirstOrThrow();
      return { version: 0, datos: aRetencion(original, false).datos };
    },
    async versionPorClave(empresa, clave) {
      const fila = await db
        .selectFrom("dato_de_retencion")
        .select(["retencion_id", "numero", "huella"])
        .where("empresa_id", "=", empresa)
        .where("clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined
        ? null
        : { retencionId: fila.retencion_id, numero: fila.numero, huella: fila.huella };
    },
    async insertarVersion(empresa, v) {
      await db
        .insertInto("dato_de_retencion")
        .values({
          empresa_id: empresa,
          retencion_id: v.retencionId,
          numero: v.numero,
          numero_de_certificado: v.datos.numeroDeCertificado,
          fecha_del_certificado: v.datos.fechaDelCertificado,
          regimen_o_codigo: v.datos.regimenOCodigo,
          base: v.datos.base,
          alicuota: v.datos.alicuota,
          referencia: v.datos.referencia,
          motivo: v.motivo,
          clave_idempotencia: v.clave,
          huella: v.huella,
          registrado_por: v.por,
        })
        .execute();
    },
    async pagosDeUnProveedor(empresa, proveedorId, limite) {
      if (!esUuid(proveedorId)) return [];
      const filas = await db
        .selectFrom("pago_a_proveedor")
        .select(COLUMNAS_DEL_PAGO)
        .where("empresa_id", "=", empresa)
        .where("proveedor_id", "=", proveedorId)
        .where("anula_a", "is", null)
        .orderBy("fecha_de_pago", "desc")
        .orderBy("id", "desc")
        .limit(limite)
        .execute();
      if (filas.length === 0) return [];
      const espejos = await db
        .selectFrom("pago_a_proveedor")
        .select(["anula_a", "motivo_de_anulacion"])
        .where("empresa_id", "=", empresa)
        .where(
          "anula_a",
          "in",
          filas.map((f) => f.id),
        )
        .execute();
      const motivos = new Map(espejos.map((e) => [e.anula_a, e.motivo_de_anulacion]));
      return filas.map((f) => ({
        pago: aPago(f),
        anulado: motivos.has(f.id),
        motivoDeAnulacion: motivos.get(f.id) ?? null,
      }));
    },
    async proveedoresConAnticipos(empresa) {
      const filas = await db
        .selectFrom("pago_a_proveedor as p")
        .select("p.proveedor_id as proveedor_id")
        .distinct()
        .where("p.empresa_id", "=", empresa)
        .where("p.tipo", "=", "ANTICIPO")
        .where("p.anula_a", "is", null)
        .orderBy("p.proveedor_id")
        .execute();
      return filas.map((f) => f.proveedor_id);
    },
    async retencionesIncompletas(empresa, filtro) {
      const cursor =
        filtro.despuesDe === null
          ? sql``
          : sql`and (fecha_de_pago, proveedor_id, id) > (${filtro.despuesDe.fechaDePago}::text, ${filtro.despuesDe.proveedorId}::uuid, ${filtro.despuesDe.id}::uuid)`;
      const r = await sql<{
        id: string;
        pago_id: string;
        proveedor_id: string;
        fecha_de_pago: string;
        tipo: string;
        descripcion: string | null;
        importe: string;
        version_de_los_datos: number;
        numero_de_certificado: string | null;
        fecha_del_certificado: string | null;
        regimen_o_codigo: string | null;
        base: string | null;
        alicuota: string | null;
        referencia: string | null;
      }>`
        with efectivas as (${RETENCIONES_VIGENTES_CON_DATOS(empresa, filtro.desde, filtro.hasta)})
        select * from efectivas where ${FALTA_ALGUNO} ${cursor}
         order by fecha_de_pago, proveedor_id, id limit ${filtro.limite}`.execute(db);
      return r.rows.map((f) => {
        if (!esTipoDeRetencion(f.tipo))
          throw new RangeError(`tipo de retención desconocido: ${f.tipo}`);
        return {
          retencionId: f.id,
          pagoId: f.pago_id,
          proveedorId: f.proveedor_id,
          fechaDePago: f.fecha_de_pago,
          tipo: f.tipo,
          descripcion: f.descripcion,
          importe: f.importe,
          versionDeLosDatos: Number(f.version_de_los_datos),
          datos: {
            numeroDeCertificado: f.numero_de_certificado,
            fechaDelCertificado: f.fecha_del_certificado,
            regimenOCodigo: f.regimen_o_codigo,
            base: f.base,
            alicuota: f.alicuota,
            referencia: f.referencia,
          },
        };
      });
    },
    async resumenDeRetenciones(empresa, desde, hasta) {
      const r = await sql<{ total: string; incompletas: string; suma: string }>`
        with efectivas as (${RETENCIONES_VIGENTES_CON_DATOS(empresa, desde, hasta)})
        select count(*)::text as total,
               (count(*) filter (where ${FALTA_ALGUNO}))::text as incompletas,
               (coalesce(sum(importe::numeric) filter (where ${FALTA_ALGUNO}), 0.00))::text as suma
          from efectivas`.execute(db);
      const f = r.rows[0];
      return {
        total: Number(f?.total ?? 0),
        incompletas: Number(f?.incompletas ?? 0),
        suma: f?.suma ?? "0.00",
      };
    },
  };
}

async function espejoDelPago(db: Kysely<ComprasDb>, empresa: EmpresaId, pagoId: string) {
  const fila = await db
    .selectFrom("pago_a_proveedor")
    .select("id")
    .where("empresa_id", "=", empresa)
    .where("anula_a", "=", pagoId)
    .executeTakeFirst();
  return fila?.id ?? null;
}
