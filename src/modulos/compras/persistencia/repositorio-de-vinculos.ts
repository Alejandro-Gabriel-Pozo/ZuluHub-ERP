import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { BaseDeComparacion } from "../dominio/cobertura-de-diferencias";
import type { ComprasDb } from "./esquema";
import { comprobanteEnElAlcance } from "./alcance-de-comprobantes";
import { esUuid } from "./filas";

/** El documento que cubre una diferencia: un comprobante de proveedor (nota de crédito, nota de débito o factura complementaria) o UNA LÍNEA de una devolución confirmada. */
export type ReferenciaDeDocumento =
  | Readonly<{ tipo: "COMPROBANTE"; comprobanteId: string }>
  | Readonly<{ tipo: "DEVOLUCION"; devolucionId: string; linea: number }>;

/** El documento que se anuló: el comprobante, o la devolución entera (cada una de sus líneas puede haber cubierto una diferencia). */
export type DocumentoAnulado =
  | Readonly<{ tipo: "COMPROBANTE"; comprobanteId: string }>
  | Readonly<{ tipo: "DEVOLUCION"; devolucionId: string }>;

export type DocumentoDeVinculo =
  | Readonly<{
      tipo: "COMPROBANTE";
      id: string;
      proveedorId: string;
      clase: string;
      naturaleza: string;
      estado: string;
      netoGravado: string;
      noGravado: string;
      exento: string;
      iva: string;
    }>
  | Readonly<{
      tipo: "DEVOLUCION";
      id: string;
      proveedorId: string;
      estado: string;
      /** La línea pedida (`null` si no existe en esa devolución): su artículo y su cantidad en la unidad de stock. */
      linea: Readonly<{ numero: number; articuloId: string; cantidad: string }> | null;
    }>;

/** La cobertura de un documento tal como quedó tomada (con cerradura): lo que puede cubrir, lo que ya cubrió y con qué base. */
export type CoberturaTomada = Readonly<{
  base: BaseDeComparacion | null;
  /** Centavos (comprobante) o `null` (línea de devolución). */
  capacidad: bigint | null;
  cubierto: bigint | null;
  /** Diezmilésimas de la unidad de stock (línea de devolución) o `null` (comprobante). */
  capacidadDeCantidad: bigint | null;
  cubiertaDeCantidad: bigint | null;
}>;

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

export type CoberturaNueva = Readonly<{
  base: BaseDeComparacion | null;
  capacidad: bigint | null;
  capacidadDeCantidad: string | null;
}>;

export type VinculoGuardado = Readonly<{
  id: string;
  diferenciaId: string;
  referencia: ReferenciaDeDocumento;
  /** Centavos de pesos. */
  importeCubierto: bigint;
  cantidadCubierta: string | null;
  vinculadoPor: string;
  vinculadoEn: string;
  huella: string;
  deshechoEn: string | null;
  deshechoPor: string | null;
  motivoDeDeshecho: "DOCUMENTO_ANULADO" | "DIFERENCIA_ANULADA" | null;
}>;

export type AltaDeVinculo = Readonly<{
  diferenciaId: string;
  referencia: ReferenciaDeDocumento;
  importeCubierto: bigint;
  cantidadCubierta: string | null;
  por: PersonaId;
  clave: string;
  huella: string;
}>;

/**
 * Los vínculos de una diferencia con sus documentos y la cobertura de cada documento (0146). Los vínculos se deshacen (nunca se borran) y lo que cubre cada documento lo suman, en la base,
 * los vínculos vivos. ORDEN ÚNICO DE CERRADURAS: documento (`tomarDocumento`, FOR SHARE) → diferencia (`bloquear` del repositorio de diferencias, FOR UPDATE) → cobertura (`tomarCobertura`,
 * FOR UPDATE); lo respetan los disparadores de la base y todos los casos de uso.
 */
export interface RepositorioDeVinculos {
  /** Toma el documento con FOR SHARE (una anulación a la vez espera) y lo devuelve; `null` si no existe en la empresa. */
  tomarDocumento(
    empresa: EmpresaId,
    referencia: ReferenciaDeDocumento,
  ): Promise<DocumentoDeVinculo | null>;
  /** Crea la cobertura del documento si no existe (con su capacidad; la base la verifica) y la toma con FOR UPDATE: lo que lee es lo último confirmado. */
  tomarCobertura(
    empresa: EmpresaId,
    referencia: ReferenciaDeDocumento,
    nueva: CoberturaNueva,
  ): Promise<CoberturaTomada>;
  /** Lo cubierto por los vínculos vivos de cada diferencia (centavos), para las que tienen alguno. */
  cubiertoPorDiferencia(
    empresa: EmpresaId,
    diferenciaIds: readonly string[],
  ): Promise<ReadonlyMap<string, bigint>>;
  vinculoPorClave(empresa: EmpresaId, clave: string): Promise<VinculoGuardado | null>;
  /** El vínculo vivo de esa diferencia con ese documento (o línea), si lo hay. */
  vinculoVivo(
    empresa: EmpresaId,
    diferenciaId: string,
    referencia: ReferenciaDeDocumento,
  ): Promise<VinculoGuardado | null>;
  /** Cuántos vínculos vivos tiene la diferencia. */
  contarVivos(empresa: EmpresaId, diferenciaId: string): Promise<number>;
  insertar(empresa: EmpresaId, alta: AltaDeVinculo): Promise<string>;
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
  /** Todos los vínculos (vivos y deshechos) de esas diferencias, del más viejo al más nuevo. */
  deLasDiferencias(
    empresa: EmpresaId,
    diferenciaIds: readonly string[],
  ): Promise<readonly VinculoGuardado[]>;
  /** Los vínculos que deshizo la anulación de ese documento (todas las líneas, si es una devolución), con el estado en que quedó cada diferencia (para dejar el rastro en la auditoría). */
  deshechosPorLaAnulacion(
    empresa: EmpresaId,
    documento: DocumentoAnulado,
  ): Promise<readonly Readonly<{ vinculo: VinculoGuardado; estadoDeLaDiferencia: string }>[]>;
}

type FilaDeVinculo = {
  id: string;
  diferencia_id: string;
  comprobante_id: string | null;
  devolucion_id: string | null;
  linea_de_devolucion: number | null;
  importe_cubierto: string;
  cantidad_cubierta: string | null;
  vinculado_por: string;
  vinculado_en: string;
  huella: string;
  deshecho_en: string | null;
  deshecho_por: string | null;
  motivo_de_deshecho: string | null;
};

const aVinculo = (f: FilaDeVinculo): VinculoGuardado => ({
  id: f.id,
  diferenciaId: f.diferencia_id,
  referencia:
    f.comprobante_id !== null
      ? { tipo: "COMPROBANTE", comprobanteId: f.comprobante_id }
      : {
          tipo: "DEVOLUCION",
          devolucionId: f.devolucion_id as string,
          linea: f.linea_de_devolucion as number,
        },
  importeCubierto: BigInt(f.importe_cubierto),
  cantidadCubierta: f.cantidad_cubierta,
  vinculadoPor: f.vinculado_por,
  vinculadoEn: f.vinculado_en,
  huella: f.huella,
  deshechoEn: f.deshecho_en,
  deshechoPor: f.deshecho_por,
  motivoDeDeshecho: f.motivo_de_deshecho as VinculoGuardado["motivoDeDeshecho"],
});

/** Las diezmilésimas exactas de una cantidad `numeric(18,4)` leída como texto («12.3400» → 123400). */
const diezmilesimas = (texto: string): bigint => BigInt(texto.replace(".", ""));

export function crearRepositorioDeVinculos(db: Kysely<ComprasDb>): RepositorioDeVinculos {
  const columnas = [
    "v.id",
    "v.diferencia_id",
    "v.comprobante_id",
    "v.devolucion_id",
    "v.linea_de_devolucion",
    sql<string>`v.importe_cubierto::text`.as("importe_cubierto"),
    sql<string | null>`v.cantidad_cubierta::text`.as("cantidad_cubierta"),
    "v.vinculado_por",
    sql<string>`v.vinculado_en::text`.as("vinculado_en"),
    "v.huella",
    sql<string | null>`v.deshecho_en::text`.as("deshecho_en"),
    "v.deshecho_por",
    "v.motivo_de_deshecho",
  ] as const;
  const desde = () => db.selectFrom("vinculo_de_diferencia as v").select(columnas);
  const delDocumento = (referencia: ReferenciaDeDocumento) =>
    referencia.tipo === "COMPROBANTE"
      ? sql<boolean>`v.comprobante_id = ${referencia.comprobanteId}`
      : sql<boolean>`v.devolucion_id = ${referencia.devolucionId} and v.linea_de_devolucion = ${referencia.linea}`;
  return {
    async tomarDocumento(empresa, referencia) {
      if (referencia.tipo === "COMPROBANTE") {
        if (!esUuid(referencia.comprobanteId)) return null;
        const f = await db
          .selectFrom("comprobante_de_proveedor as c")
          .select([
            "c.id",
            "c.proveedor_id",
            "c.clase",
            "c.naturaleza",
            "c.estado",
            sql<string>`c.neto_gravado::text`.as("neto_gravado"),
            sql<string>`c.no_gravado::text`.as("no_gravado"),
            sql<string>`c.exento::text`.as("exento"),
            sql<string>`c.iva::text`.as("iva"),
          ])
          .where("c.empresa_id", "=", empresa)
          .where("c.id", "=", referencia.comprobanteId)
          .forShare()
          .executeTakeFirst();
        return f === undefined
          ? null
          : {
              tipo: "COMPROBANTE",
              id: f.id,
              proveedorId: f.proveedor_id,
              clase: f.clase,
              naturaleza: f.naturaleza,
              estado: f.estado,
              netoGravado: f.neto_gravado,
              noGravado: f.no_gravado,
              exento: f.exento,
              iva: f.iva,
            };
      }
      if (!esUuid(referencia.devolucionId)) return null;
      const d = await db
        .selectFrom("devolucion_a_proveedor as d")
        .select(["d.id", "d.proveedor_id", "d.estado"])
        .where("d.empresa_id", "=", empresa)
        .where("d.id", "=", referencia.devolucionId)
        .forShare()
        .executeTakeFirst();
      if (d === undefined) return null;
      const l = await db
        .selectFrom("linea_de_devolucion as l")
        .select(["l.numero", "l.articulo_id", sql<string>`l.cantidad::text`.as("cantidad")])
        .where("l.empresa_id", "=", empresa)
        .where("l.devolucion_id", "=", referencia.devolucionId)
        .where("l.numero", "=", referencia.linea)
        .executeTakeFirst();
      return {
        tipo: "DEVOLUCION",
        id: d.id,
        proveedorId: d.proveedor_id,
        estado: d.estado,
        linea:
          l === undefined
            ? null
            : { numero: l.numero, articuloId: l.articulo_id, cantidad: l.cantidad },
      };
    },
    async tomarCobertura(empresa, referencia, nueva) {
      await db
        .insertInto("cobertura_de_documento")
        .values(
          referencia.tipo === "COMPROBANTE"
            ? {
                empresa_id: empresa,
                comprobante_id: referencia.comprobanteId,
                devolucion_id: null,
                linea_de_devolucion: null,
                base_de_comparacion: nueva.base,
                capacidad_en_centavos: nueva.capacidad === null ? null : String(nueva.capacidad),
                cubierto_en_centavos: "0",
                capacidad_de_cantidad: null,
                cubierta_de_cantidad: null,
              }
            : {
                empresa_id: empresa,
                comprobante_id: null,
                devolucion_id: referencia.devolucionId,
                linea_de_devolucion: referencia.linea,
                base_de_comparacion: null,
                capacidad_en_centavos: null,
                cubierto_en_centavos: null,
                capacidad_de_cantidad: nueva.capacidadDeCantidad,
                cubierta_de_cantidad: "0",
              },
        )
        .onConflict((oc) => oc.doNothing())
        .execute();
      let consulta = db
        .selectFrom("cobertura_de_documento as c")
        .select([
          "c.base_de_comparacion",
          sql<string | null>`c.capacidad_en_centavos::text`.as("capacidad"),
          sql<string | null>`c.cubierto_en_centavos::text`.as("cubierto"),
          sql<string | null>`c.capacidad_de_cantidad::text`.as("capacidad_de_cantidad"),
          sql<string | null>`c.cubierta_de_cantidad::text`.as("cubierta_de_cantidad"),
        ])
        .where("c.empresa_id", "=", empresa);
      consulta =
        referencia.tipo === "COMPROBANTE"
          ? consulta.where("c.comprobante_id", "=", referencia.comprobanteId)
          : consulta
              .where("c.devolucion_id", "=", referencia.devolucionId)
              .where("c.linea_de_devolucion", "=", referencia.linea);
      const f = await consulta.forUpdate().executeTakeFirstOrThrow();
      return {
        base: f.base_de_comparacion as BaseDeComparacion | null,
        capacidad: f.capacidad === null ? null : BigInt(f.capacidad),
        cubierto: f.cubierto === null ? null : BigInt(f.cubierto),
        capacidadDeCantidad:
          f.capacidad_de_cantidad === null ? null : diezmilesimas(f.capacidad_de_cantidad),
        cubiertaDeCantidad:
          f.cubierta_de_cantidad === null ? null : diezmilesimas(f.cubierta_de_cantidad),
      };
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
            : comprobanteEnElAlcance(pedido.sucursales, pedido.personaId),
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
    async cubiertoPorDiferencia(empresa, diferenciaIds) {
      const validos = diferenciaIds.filter(esUuid);
      if (validos.length === 0) return new Map();
      const filas = await db
        .selectFrom("vinculo_de_diferencia as v")
        .select(["v.diferencia_id", sql<string>`sum(v.importe_cubierto)::text`.as("cubierto")])
        .where("v.empresa_id", "=", empresa)
        .where("v.diferencia_id", "in", validos)
        .where("v.deshecho_en", "is", null)
        .groupBy("v.diferencia_id")
        .execute();
      return new Map(filas.map((f) => [f.diferencia_id, BigInt(f.cubierto)]));
    },
    async vinculoPorClave(empresa, clave) {
      const f = await desde()
        .where("v.empresa_id", "=", empresa)
        .where("v.clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return f === undefined ? null : aVinculo(f);
    },
    async vinculoVivo(empresa, diferenciaId, referencia) {
      if (!esUuid(diferenciaId)) return null;
      const f = await desde()
        .where("v.empresa_id", "=", empresa)
        .where("v.diferencia_id", "=", diferenciaId)
        .where("v.deshecho_en", "is", null)
        .where(delDocumento(referencia))
        .executeTakeFirst();
      return f === undefined ? null : aVinculo(f);
    },
    async contarVivos(empresa, diferenciaId) {
      if (!esUuid(diferenciaId)) return 0;
      const f = await db
        .selectFrom("vinculo_de_diferencia as v")
        .select(sql<string>`count(*)::text`.as("n"))
        .where("v.empresa_id", "=", empresa)
        .where("v.diferencia_id", "=", diferenciaId)
        .where("v.deshecho_en", "is", null)
        .executeTakeFirstOrThrow();
      return Number(f.n);
    },
    async insertar(empresa, alta) {
      const f = await db
        .insertInto("vinculo_de_diferencia")
        .values({
          empresa_id: empresa,
          diferencia_id: alta.diferenciaId,
          comprobante_id:
            alta.referencia.tipo === "COMPROBANTE" ? alta.referencia.comprobanteId : null,
          devolucion_id:
            alta.referencia.tipo === "DEVOLUCION" ? alta.referencia.devolucionId : null,
          linea_de_devolucion: alta.referencia.tipo === "DEVOLUCION" ? alta.referencia.linea : null,
          importe_cubierto: String(alta.importeCubierto),
          cantidad_cubierta: alta.cantidadCubierta,
          vinculado_por: alta.por,
          clave_idempotencia: alta.clave,
          huella: alta.huella,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return f.id;
    },
    async deLasDiferencias(empresa, diferenciaIds) {
      const validos = diferenciaIds.filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await desde()
        .where("v.empresa_id", "=", empresa)
        .where("v.diferencia_id", "in", validos)
        .orderBy("v.vinculado_en")
        .orderBy("v.id")
        .execute();
      return filas.map(aVinculo);
    },
    async deshechosPorLaAnulacion(empresa, documento) {
      const filas = await desde()
        .innerJoin("diferencia_de_compra as d", (j) =>
          j.onRef("d.id", "=", "v.diferencia_id").onRef("d.empresa_id", "=", "v.empresa_id"),
        )
        .select("d.estado as estado_de_la_diferencia")
        .where("v.empresa_id", "=", empresa)
        .where("v.motivo_de_deshecho", "=", "DOCUMENTO_ANULADO")
        .where(
          documento.tipo === "COMPROBANTE"
            ? sql<boolean>`v.comprobante_id = ${documento.comprobanteId}`
            : sql<boolean>`v.devolucion_id = ${documento.devolucionId}`,
        )
        .orderBy("v.id")
        .execute();
      return filas.map((f) => ({
        vinculo: aVinculo(f),
        estadoDeLaDiferencia: f.estado_de_la_diferencia,
      }));
    },
  };
}
