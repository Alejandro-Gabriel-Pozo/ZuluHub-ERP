import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { imputacionVigenteTocaElAlcance } from "./alcance-de-comprobantes";
import { esUuid } from "./filas";
import {
  REGLA_VIGENTE,
  reglaDeRepartoDesde,
  type ReglaDeReparto,
} from "../dominio/reparto-del-gasto";

/**
 * Lo propio de un GASTO (Compras, tramo GS-2): la imputación del comprobante por sucursal, la lista de gastos y la búsqueda de uno parecido (el aviso de «gasto repetido»). El comprobante, sus renglones, sus importes
 * y sus tributos son los de siempre (`RepositorioDeComprobantes` y `RepositorioDeDetalleDeComprobantes`: una regla, un lugar). La imputación es de solo inserción y entra en la transacción de su comprobante (la base lo
 * exige y confirma que suma 100,00 al terminar); todo lo que se lee filtra por la empresa del contexto y por la naturaleza `GASTO`.
 */

export type FilaDeImputacion = Readonly<{
  numero: number;
  /** `null` = «sin sucursal» (administración central). */
  sucursalId: string | null;
  /** Texto decimal de dos decimales (`"60.00"`). */
  porcentaje: string;
}>;

/** La imputación VIGENTE de un gasto: la de su último ajuste (`ajusteNumero` ≥ 1) o, si no tuvo ninguno, la original (`ajusteNumero` 0). */
export type ImputacionVigente = Readonly<{
  ajusteNumero: number;
  /** La regla de centavos guardada con esa imputación (la del ajuste o, sin ajustes, la del comprobante). */
  regla: ReglaDeReparto;
  filas: readonly FilaDeImputacion[];
}>;

export type FilaDeAjuste = Readonly<{
  numero: number;
  motivo: string;
  registradoPor: string;
  registradoEn: Date;
  filas: readonly FilaDeImputacion[];
}>;

export type FilaDeGastoDeLista = Readonly<{
  id: string;
  proveedorId: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fechaNegocio: string;
  /** El mes de IVA (`AAAA-MM-01`); `null` si no se guardó. */
  periodo: string | null;
  totalSegunFactura: string;
  estado: "REGISTRADO" | "ANULADO";
  /** Los rubros de los renglones (nombres, sin repetir, en orden). */
  rubros: readonly string[];
}>;

export type FiltroDeListaDeGastos = Readonly<{
  despuesDe: Readonly<{ fechaNegocio: string; id: string }> | null;
  limite: number;
  /** `null` = alcance sobre TODAS las sucursales; una lista = solo los gastos cuya imputación cae TODA en ella («sin sucursal» no cae en ninguna lista; una lista vacía no trae ninguno). */
  alcance: readonly string[] | null;
}>;

export interface RepositorioDeGastos {
  insertarImputaciones(
    empresa: EmpresaId,
    comprobanteId: string,
    filas: readonly FilaDeImputacion[],
  ): Promise<void>;
  imputacionesDe(empresa: EmpresaId, comprobanteId: string): Promise<readonly FilaDeImputacion[]>;
  /** El período de un comprobante si es un GASTO (`null` dentro del objeto = sin período guardado); `null` si no existe, es de otra empresa o no es un gasto. */
  periodoDe(
    empresa: EmpresaId,
    comprobanteId: string,
  ): Promise<Readonly<{ periodo: string | null }> | null>;
  /** Un gasto NO anulado del mismo proveedor, por el mismo total según la factura y con la fecha a lo sumo 7 días antes o después (el aviso de repetido; no bloquea). */
  parecidoA(
    empresa: EmpresaId,
    proveedorId: string,
    totalSegunFactura: string,
    fechaDelComprobante: string,
  ): Promise<Readonly<{ id: string }> | null>;
  lista(empresa: EmpresaId, filtro: FiltroDeListaDeGastos): Promise<readonly FilaDeGastoDeLista[]>;
  /** La imputación vigente (la del último ajuste, o la original si no hubo): lo que usan el alcance, la lista y la ficha. Vacía solo si el comprobante no existe o no es un gasto. */
  imputacionVigenteDe(empresa: EmpresaId, comprobanteId: string): Promise<ImputacionVigente>;
  /** Los ajustes del gasto, del primero al último, cada uno con su reparto (para el historial). */
  ajustesDe(empresa: EmpresaId, comprobanteId: string): Promise<readonly FilaDeAjuste[]>;
  /** El ajuste que guardó esa clave en esta empresa, si hay (la repetición se decide por su huella). */
  ajustePorClave(
    empresa: EmpresaId,
    clave: string,
  ): Promise<Readonly<{ comprobanteId: string; numero: number; huella: string }> | null>;
  /** El número del último ajuste del gasto (0 si no tuvo ninguno). Se lee con el comprobante bloqueado. */
  ultimoAjusteDe(empresa: EmpresaId, comprobanteId: string): Promise<number>;
  /** Guarda un ajuste con su reparto (la base exige que suma 100,00 al confirmar y que lleve el número siguiente). */
  insertarAjuste(
    empresa: EmpresaId,
    comprobanteId: string,
    ajuste: Readonly<{
      numero: number;
      motivo: string;
      clave: string;
      huella: string;
      por: string;
      filas: readonly FilaDeImputacion[];
    }>,
  ): Promise<void>;
}

export function crearRepositorioDeGastos(db: Kysely<ComprasDb>): RepositorioDeGastos {
  return {
    async insertarImputaciones(empresa, comprobanteId, filas) {
      if (filas.length === 0) return;
      await db
        .insertInto("imputacion_de_comprobante")
        .values(
          filas.map((f) => ({
            empresa_id: empresa,
            comprobante_id: comprobanteId,
            numero: f.numero,
            sucursal_id: f.sucursalId,
            porcentaje: f.porcentaje,
          })),
        )
        .execute();
    },
    async imputacionesDe(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return [];
      const filas = await db
        .selectFrom("imputacion_de_comprobante")
        .select(["numero", "sucursal_id", "porcentaje"])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .orderBy("numero")
        .execute();
      return filas.map((f) => ({
        numero: f.numero,
        sucursalId: f.sucursal_id,
        porcentaje: f.porcentaje,
      }));
    },
    async periodoDe(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return null;
      const fila = await db
        .selectFrom("comprobante_de_proveedor")
        .select(sql<string | null>`periodo::text`.as("periodo"))
        .where("empresa_id", "=", empresa)
        .where("id", "=", comprobanteId)
        .where("naturaleza", "=", "GASTO")
        .executeTakeFirst();
      return fila === undefined ? null : { periodo: fila.periodo };
    },
    async parecidoA(empresa, proveedorId, totalSegunFactura, fechaDelComprobante) {
      if (!esUuid(proveedorId)) return null;
      const fila = await db
        .selectFrom("comprobante_de_proveedor")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("proveedor_id", "=", proveedorId)
        .where("naturaleza", "=", "GASTO")
        .where("estado", "<>", "ANULADO")
        .where(sql<boolean>`total_segun_factura = ${totalSegunFactura}::numeric`)
        .where(
          sql<boolean>`fecha_del_comprobante between (${fechaDelComprobante}::date - 7) and (${fechaDelComprobante}::date + 7)`,
        )
        .orderBy("id")
        .limit(1)
        .executeTakeFirst();
      return fila === undefined ? null : { id: fila.id };
    },
    async lista(empresa, filtro) {
      let consulta = db
        .selectFrom("comprobante_de_proveedor as c")
        .select([
          "c.id",
          "c.proveedor_id",
          "c.tipo",
          "c.punto_de_venta",
          "c.numero",
          "c.estado",
          sql<string>`c.fecha_negocio::text`.as("fecha_negocio"),
          sql<string | null>`c.periodo::text`.as("periodo"),
          sql<string>`c.total_segun_factura::text`.as("total_segun_factura"),
          sql<
            string[]
          >`coalesce((select array_agg(distinct r.nombre order by r.nombre) from linea_de_comprobante l
            join rubro_de_gasto r on r.empresa_id = l.empresa_id and r.id = l.concepto_id
            where l.empresa_id = c.empresa_id and l.comprobante_id = c.id), '{}')`.as("rubros"),
        ])
        .where("c.empresa_id", "=", empresa)
        .where("c.naturaleza", "=", "GASTO")
        .where("c.clase", "=", "FACTURA");
      if (filtro.despuesDe !== null) {
        const d = filtro.despuesDe;
        consulta = consulta.where(
          sql<boolean>`(c.fecha_negocio, c.id) < (${d.fechaNegocio}::date, ${d.id}::uuid)`,
        );
      }
      if (filtro.alcance !== null) {
        const ids = filtro.alcance;
        // Los gastos cuya imputación VIGENTE (la del último ajuste o, si no hubo, la original) toca al menos una sucursal del alcance (ver, DEC-COM-177).
        consulta = consulta.where(imputacionVigenteTocaElAlcance(ids));
      }
      const filas = await consulta
        .orderBy(sql`c.fecha_negocio`, "desc")
        .orderBy("c.id", "desc")
        .limit(filtro.limite)
        .execute();
      return filas.map((f) => {
        if (f.estado !== "REGISTRADO" && f.estado !== "ANULADO") {
          throw new RangeError(`estado de comprobante desconocido: ${f.estado}`);
        }
        return {
          id: f.id,
          proveedorId: f.proveedor_id,
          tipo: f.tipo,
          puntoDeVenta: f.punto_de_venta,
          numero: f.numero,
          fechaNegocio: f.fecha_negocio,
          periodo: f.periodo,
          totalSegunFactura: f.total_segun_factura,
          estado: f.estado,
          rubros: f.rubros,
        };
      });
    },
    async imputacionVigenteDe(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return { ajusteNumero: 0, regla: REGLA_VIGENTE, filas: [] };
      const ajusteNumero = await this.ultimoAjusteDe(empresa, comprobanteId);
      if (ajusteNumero === 0) {
        const comprobante = await db
          .selectFrom("comprobante_de_proveedor")
          .select("regla_de_reparto")
          .where("empresa_id", "=", empresa)
          .where("id", "=", comprobanteId)
          .executeTakeFirst();
        return {
          ajusteNumero: 0,
          // Un comprobante que no existe no trae filas: la regla no se usa.
          regla:
            comprobante === undefined
              ? REGLA_VIGENTE
              : reglaDeRepartoDesde(comprobante.regla_de_reparto),
          filas: await this.imputacionesDe(empresa, comprobanteId),
        };
      }
      const ajuste = await db
        .selectFrom("ajuste_de_imputacion")
        .select("regla_de_reparto")
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("numero", "=", ajusteNumero)
        .executeTakeFirstOrThrow();
      const filas = await db
        .selectFrom("imputacion_de_ajuste")
        .select(["numero", "sucursal_id", "porcentaje"])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .where("ajuste_numero", "=", ajusteNumero)
        .orderBy("numero")
        .execute();
      return {
        ajusteNumero,
        regla: reglaDeRepartoDesde(ajuste.regla_de_reparto),
        filas: filas.map((f) => ({
          numero: f.numero,
          sucursalId: f.sucursal_id,
          porcentaje: f.porcentaje,
        })),
      };
    },
    async ajustesDe(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return [];
      const ajustes = await db
        .selectFrom("ajuste_de_imputacion")
        .select(["numero", "motivo", "registrado_por", "registrado_en"])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .orderBy("numero")
        .execute();
      if (ajustes.length === 0) return [];
      const filas = await db
        .selectFrom("imputacion_de_ajuste")
        .select(["ajuste_numero", "numero", "sucursal_id", "porcentaje"])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .orderBy("ajuste_numero")
        .orderBy("numero")
        .execute();
      return ajustes.map((a) => ({
        numero: a.numero,
        motivo: a.motivo,
        registradoPor: a.registrado_por,
        registradoEn: a.registrado_en,
        filas: filas
          .filter((f) => f.ajuste_numero === a.numero)
          .map((f) => ({ numero: f.numero, sucursalId: f.sucursal_id, porcentaje: f.porcentaje })),
      }));
    },
    async ajustePorClave(empresa, clave) {
      const fila = await db
        .selectFrom("ajuste_de_imputacion")
        .select(["comprobante_id", "numero", "huella"])
        .where("empresa_id", "=", empresa)
        .where("clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined
        ? null
        : { comprobanteId: fila.comprobante_id, numero: fila.numero, huella: fila.huella };
    },
    async ultimoAjusteDe(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return 0;
      const fila = await db
        .selectFrom("ajuste_de_imputacion")
        .select(sql<number>`coalesce(max(numero), 0)::int`.as("ultimo"))
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return fila?.ultimo ?? 0;
    },
    async insertarAjuste(empresa, comprobanteId, ajuste) {
      await db
        .insertInto("ajuste_de_imputacion")
        .values({
          empresa_id: empresa,
          comprobante_id: comprobanteId,
          numero: ajuste.numero,
          motivo: ajuste.motivo,
          clave_idempotencia: ajuste.clave,
          huella: ajuste.huella,
          registrado_por: ajuste.por,
          regla_de_reparto: REGLA_VIGENTE,
        })
        .execute();
      await db
        .insertInto("imputacion_de_ajuste")
        .values(
          ajuste.filas.map((f) => ({
            empresa_id: empresa,
            comprobante_id: comprobanteId,
            ajuste_numero: ajuste.numero,
            numero: f.numero,
            sucursal_id: f.sucursalId,
            porcentaje: f.porcentaje,
          })),
        )
        .execute();
    },
  };
}
