import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { AltaDelMovimiento } from "../dominio/anulacion";
import type { OrigenParaNombrar } from "../nombre-del-movimiento";
import type { CajaDb } from "./esquema";

/**
 * De dónde salió cada movimiento manual de la página, egreso o ingreso (PR-CAJ-2, F-06): dos lecturas acotadas a esos movimientos de la página, nunca una por fila. Primero `movimiento_de_dinero` (la salida de dinero y la devolución de un cobro tienen
 * su fila ahí, atada por `movimiento_id`: la categoría de devolución es lo que la distingue de una salida); los que no figuran se buscan en la auditoría de su alta (`MOVIMIENTO_MANUAL_REGISTRADO`), que es donde queda el
 * origen de un pago a un proveedor. Sin fila en ninguna, el egreso no tiene origen conocido y se muestra como «egreso manual». Todo filtrado por empresa. Solo lectura.
 */
export async function origenesDeLosMovimientos(
  db: Kysely<CajaDb>,
  empresa: EmpresaId,
  ids: readonly string[],
): Promise<Map<string, OrigenParaNombrar>> {
  const origenes = new Map<string, OrigenParaNombrar>();
  if (ids.length === 0) return origenes;
  const deDinero = await db
    .selectFrom("movimiento_de_dinero")
    .select(["movimiento_id", "categoria"])
    .where("empresa_id", "=", empresa)
    .where("movimiento_id", "in", [...ids])
    .execute();
  for (const fila of deDinero) {
    if (fila.movimiento_id === null) continue;
    origenes.set(
      fila.movimiento_id,
      fila.categoria === "DEVOLUCION_DE_UN_COBRO" ? "DEVOLUCION" : "SALIDA_DE_DINERO",
    );
  }
  const sinOrigen = ids.filter((id) => !origenes.has(id));
  if (sinOrigen.length === 0) return origenes;
  const auditados = await sql<{ entidad_id: string; origen_tipo: string | null }>`
    select entidad_id, despues ->> 'origenTipo' as origen_tipo
    from auditoria_empresa
    where empresa_id = ${empresa}
      and entidad = 'movimiento_caja'
      and accion = 'MOVIMIENTO_MANUAL_REGISTRADO'
      and entidad_id in (${sql.join(sinOrigen)})`.execute(db);
  for (const fila of auditados.rows) {
    const origen = fila.origen_tipo;
    if (
      origen === "PAGO_A_PROVEEDOR" ||
      origen === "REINTEGRO_DE_PROVEEDOR" ||
      origen === "ANULACION_DE_PAGO_A_PROVEEDOR"
    ) {
      origenes.set(fila.entidad_id, origen);
    }
  }
  return origenes;
}

/** La constancia del alta de cada movimiento manual pedido (`MOVIMIENTO_MANUAL_REGISTRADO`, insert-only): el que no figura no tiene constancia. Filtrado por empresa. Solo lectura. */
export async function altasDeLosMovimientos(
  db: Kysely<CajaDb>,
  empresa: EmpresaId,
  ids: readonly string[],
): Promise<Map<string, AltaDelMovimiento>> {
  if (ids.length === 0) return new Map();
  const filas = await sql<{
    entidad_id: string;
    origen_tipo: string | null;
    origen_id: string | null;
  }>`
    select entidad_id, despues ->> 'origenTipo' as origen_tipo, despues ->> 'origenId' as origen_id
    from auditoria_empresa
    where empresa_id = ${empresa}
      and entidad = 'movimiento_caja'
      and accion = 'MOVIMIENTO_MANUAL_REGISTRADO'
      and entidad_id in (${sql.join(ids)})`.execute(db);
  return new Map(
    filas.rows.map((f) => [f.entidad_id, { origenTipo: f.origen_tipo, origenId: f.origen_id }]),
  );
}
