import { sql, type Kysely } from "kysely";
import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { StockDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * Las excepciones del control `stock.existencia_negativa` (DEC-STK-025): cada renglón que quedó en negativo porque el control lo permitió (o la
 * persona lo confirmó). La fuente es la auditoría `CONTROL_EXCEPCION` que `registrarMovimientoEnTx` escribe en la MISMA transacción que el
 * movimiento: esta lectura no escribe nada y no guarda una copia. Entra por el movimiento (su fecha de negocio es el «día» del reporte, nunca la hora
 * en que se registró) y busca su auditoría por `(empresa_id, entidad_id)`, que cubre el índice parcial de la migración 0200. Una sola sentencia: lectura
 * consistente. La cantidad viaja como TEXTO decimal exacto (ADR-006).
 *
 * El alcance se aplica por la sucursal del depósito del movimiento; sin sucursales en el alcance, nada. Un id mal formado devuelve vacío (no lanza).
 */

export type ExcepcionLeida = Readonly<{
  /** El número del registro de auditoría: da un orden estable. */
  auditoriaId: string;
  movimientoId: string;
  fechaDeNegocio: FechaCivil;
  sucursalId: string;
  depositoId: string;
  productoId: string;
  /** `null` si el producto ya no figura (no debería pasar: la base lo referencia). */
  nombre: string | null;
  /** Texto decimal exacto, negativo. */
  existenciaResultante: string;
  /** `AVISAR` o `PERMITIR`: el nivel que regía cuando pasó. */
  nivel: string;
  /** La persona aceptó el aviso antes de que quedara en negativo. */
  avisoAceptado: boolean;
  /** `null` si la acción la hizo el sistema. */
  actorPersonaId: string | null;
  /** De dónde salió el movimiento: `EJEMPLAR_DE_TICKET` (una venta), `MANUAL`, etc. */
  origenTipo: string;
}>;

export interface LecturasDeExcepcionesDeNegativo {
  /** Las excepciones de los movimientos cuya fecha de negocio es ese día, en las sucursales del alcance. Orden: movimiento y número de registro. */
  delDia(
    empresa: EmpresaId,
    filtro: Readonly<{ alcance: AlcanceDeSucursales; fecha: FechaCivil }>,
  ): Promise<ExcepcionLeida[]>;
  /** Las de UN origen (el ejemplar del ticket de una venta), en las sucursales del alcance. */
  deUnOrigen(
    empresa: EmpresaId,
    filtro: Readonly<{ alcance: AlcanceDeSucursales; origenTipo: string; origenId: string }>,
  ): Promise<ExcepcionLeida[]>;
}

type Fila = {
  auditoria_id: string;
  movimiento_id: string;
  fecha_negocio: string;
  sucursal_id: string;
  deposito_id: string;
  producto_id: string;
  nombre: string | null;
  existencia_resultante: string;
  nivel: string;
  aviso_aceptado: boolean | null;
  actor_persona_id: string | null;
  origen_tipo: string;
};

function aExcepcion(f: Fila): ExcepcionLeida {
  const fecha = fechaCivilDesdeTexto(f.fecha_negocio);
  // La base devuelve `date::text` (AAAA-MM-DD): otra forma es un defecto, no un dato (ADR-004).
  if (!fecha.ok)
    throw new Error(`excepciones de stock: fecha de negocio inesperada (${f.fecha_negocio})`);
  return {
    auditoriaId: f.auditoria_id,
    movimientoId: f.movimiento_id,
    fechaDeNegocio: fecha.valor,
    sucursalId: f.sucursal_id,
    depositoId: f.deposito_id,
    productoId: f.producto_id,
    nombre: f.nombre,
    existenciaResultante: f.existencia_resultante,
    nivel: f.nivel,
    avisoAceptado: f.aviso_aceptado === true,
    actorPersonaId: f.actor_persona_id,
    origenTipo: f.origen_tipo,
  };
}

const sinSucursales = (alcance: AlcanceDeSucursales): boolean =>
  alcance !== "TODAS" && alcance.length === 0;

const enElAlcance = (alcance: AlcanceDeSucursales) =>
  alcance === "TODAS" ? sql`` : sql`and d.sucursal_id in (${sql.join([...alcance])})`;

// `productoId` de la auditoría es siempre un uuid (el del producto; si el detalle no lo trajo, el del artículo y entonces no hay nombre: sale `null`).
const BASE = sql`
  select a.id::text as auditoria_id, m.id::text as movimiento_id, m.fecha_negocio::text as fecha_negocio,
         d.sucursal_id::text as sucursal_id, m.deposito_id::text as deposito_id,
         coalesce(a.despues ->> 'productoId', '') as producto_id, p.nombre as nombre,
         coalesce(a.despues ->> 'existenciaResultante', '') as existencia_resultante,
         coalesce(a.despues ->> 'nivel', '') as nivel,
         (a.despues ->> 'avisoAceptado')::boolean as aviso_aceptado,
         a.actor_persona_id::text as actor_persona_id, m.origen_tipo as origen_tipo
    from movimiento_de_stock m
    join deposito d on d.empresa_id = m.empresa_id and d.id = m.deposito_id
    join auditoria_empresa a
      on a.empresa_id = m.empresa_id and a.entidad = 'movimiento_de_stock' and a.entidad_id = m.id::text
     and a.accion = 'CONTROL_EXCEPCION' and a.despues ->> 'control' = 'stock.existencia_negativa'
    left join producto p
      on p.empresa_id = m.empresa_id and p.id = (a.despues ->> 'productoId')::uuid`;

export function crearLecturasDeExcepcionesDeNegativo(
  db: Kysely<StockDb>,
): LecturasDeExcepcionesDeNegativo {
  return {
    async delDia(empresa, filtro) {
      if (sinSucursales(filtro.alcance)) return [];
      const { rows } = await sql<Fila>`
        ${BASE}
       where m.empresa_id = ${empresa} and m.fecha_negocio = ${filtro.fecha}::date
         ${enElAlcance(filtro.alcance)}
       order by m.registrado_en, m.id, a.id`.execute(db);
      return rows.map(aExcepcion);
    },
    async deUnOrigen(empresa, filtro) {
      if (sinSucursales(filtro.alcance) || !esUuid(filtro.origenId)) return [];
      const { rows } = await sql<Fila>`
        ${BASE}
       where m.empresa_id = ${empresa} and m.origen_tipo = ${filtro.origenTipo} and m.origen_id = ${filtro.origenId}::uuid
         ${enElAlcance(filtro.alcance)}
       order by m.registrado_en, m.id, a.id`.execute(db);
      return rows.map(aExcepcion);
    },
  };
}
