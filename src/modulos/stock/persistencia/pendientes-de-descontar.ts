import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { StockDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * LO VENDIDO QUE NO SE DESCONTÓ (DEC-STK-030): cada constancia `STOCK_NO_DESCONTADO` de la auditoría es un pendiente, hasta que otra `STOCK_SIN_DESCONTAR_RESUELTO` de la misma venta, renglón, producto y motivo
 * la cierra (el índice único de 0343 la deja una sola vez). Solo lee; el id de un pendiente es el de su constancia.
 */

export type EntidadDePendiente = "ejemplar_de_ticket" | "anulacion_de_item";
export type ComoSeResolvio = "DESCONTADO" | "AJUSTADO_A_MANO" | "TICKET_ANULADO";

export type VentaAnotada = Readonly<{
  productoId: string;
  unidadDeVentaId: string;
  varianteVersionDeOpcionId: string | null;
  opciones: readonly string[];
}>;

export type PendienteDeDescontar = Readonly<{
  id: string;
  entidad: EntidadDePendiente;
  entidadId: string;
  /** `null` en lo anotado antes de guardar el renglón: no se puede recalcular. */
  renglon: string | null;
  venta: VentaAnotada | null;
  productoId: string;
  nombre: string | null;
  cantidades: readonly string[];
  motivo: string;
  sucursalId: string;
  anotadoEn: Date;
  /** El día de negocio de la sucursal en que se anotó (AAAA-MM-DD). */
  fecha: string;
  resuelto: ComoSeResolvio | null;
}>;

export interface LecturasDePendientesDeDescontar {
  /** Los pendientes sin resolver de la sucursal, el más viejo primero, hasta `limite`. */
  pendientes(empresa: EmpresaId, sucursal: string, limite: number): Promise<PendienteDeDescontar[]>;
  /** Uno, resuelto o no. */
  pendiente(empresa: EmpresaId, id: string): Promise<PendienteDeDescontar | null>;
  /** Todos los de una venta (o anulación), resueltos o no. */
  pendientesDe(
    empresa: EmpresaId,
    entidad: EntidadDePendiente,
    entidadId: string,
  ): Promise<PendienteDeDescontar[]>;
  /** Cuándo se aplicó el último conteo del depósito posterior a `desde`; `null` si no hubo. */
  ultimoConteoAplicadoDespues(
    empresa: EmpresaId,
    depositoId: string,
    desde: Date,
  ): Promise<Date | null>;
}

type Fila = Readonly<{
  id: string;
  entidad: string;
  entidad_id: string;
  despues: Readonly<Record<string, unknown>>;
  creado_en: Date;
  fecha: string;
  nombre: string | null;
  como: string | null;
}>;

function aPendiente(f: Fila): PendienteDeDescontar {
  const d = f.despues;
  const venta = d["venta"] as VentaAnotada | undefined;
  return {
    id: String(f.id),
    entidad: f.entidad as EntidadDePendiente,
    entidadId: f.entidad_id,
    renglon: typeof d["renglon"] === "string" ? d["renglon"] : null,
    venta: venta ?? null,
    productoId: String(d["productoId"]),
    nombre: f.nombre,
    cantidades: (d["cantidades"] as string[] | undefined) ?? [],
    motivo: String(d["motivo"]),
    sucursalId: String(d["sucursalId"]),
    anotadoEn: f.creado_en,
    fecha: f.fecha,
    resuelto: (f.como as ComoSeResolvio | null) ?? null,
  };
}

export function crearLecturasDePendientesDeDescontar(
  db: Kysely<StockDb>,
): LecturasDePendientesDeDescontar {
  const leer = async (empresa: EmpresaId, donde: ReturnType<typeof sql>, limite: number) => {
    const { rows } = await sql<Fila>`
      select a.id::text as id, a.entidad, a.entidad_id, a.despues, a.creado_en,
             fecha_de_negocio_de(a.empresa_id, (a.despues ->> 'sucursalId')::uuid, a.creado_en)::text as fecha,
             p.nombre, r.despues ->> 'como' as como
        from auditoria_empresa a
        left join producto p on p.empresa_id = a.empresa_id and p.id = (a.despues ->> 'productoId')::uuid
        left join auditoria_empresa r
          on r.empresa_id = a.empresa_id and r.accion = 'STOCK_SIN_DESCONTAR_RESUELTO'
         and r.entidad = a.entidad and r.entidad_id = a.entidad_id
         and coalesce(r.despues ->> 'renglon', '') = coalesce(a.despues ->> 'renglon', '')
         and r.despues ->> 'productoId' = a.despues ->> 'productoId'
         and r.despues ->> 'motivo' = a.despues ->> 'motivo'
       where a.empresa_id = ${empresa} and a.accion = 'STOCK_NO_DESCONTADO' and ${donde}
       order by a.id
       limit ${limite}`.execute(db);
    return rows.map(aPendiente);
  };
  return {
    pendientes: (empresa, sucursal, limite) =>
      leer(empresa, sql`a.despues ->> 'sucursalId' = ${sucursal} and r.id is null`, limite),
    async pendiente(empresa, id) {
      if (!/^[1-9][0-9]{0,18}$/.test(id)) return null;
      const [uno] = await leer(empresa, sql`a.id = ${id}::bigint`, 1);
      return uno ?? null;
    },
    pendientesDe: (empresa, entidad, entidadId) =>
      leer(empresa, sql`a.entidad = ${entidad} and a.entidad_id = ${entidadId}`, 1000),
    async ultimoConteoAplicadoDespues(empresa, depositoId, desde) {
      if (!esUuid(depositoId)) return null;
      const { rows } = await sql<{ cuando: Date | null }>`
        select max(resuelto_en) as cuando from conteo_fisico
         where empresa_id = ${empresa} and deposito_id = ${depositoId} and estado = 'APLICADO' and resuelto_en > ${desde}`.execute(
        db,
      );
      return rows[0]?.cuando ?? null;
    },
  };
}
