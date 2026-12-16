import { sql, type RawBuilder } from "kysely";

/**
 * El ALCANCE DE SUCURSALES de un comprobante de proveedor, en SQL (una sola vez; lo usan la lista de gastos y las lecturas del proveedor). El comprobante se llama `c` en la consulta que lo usa.
 * Un comprobante no lleva sucursal propia: se deriva.
 *  - GASTO: la imputación VIGENTE (la del último ajuste o, si no hubo, la original) cae TODA en el alcance; «sin sucursal» no cae en ninguna lista (misma regla que `alcanzaAlGasto`).
 *  - MERCADERÍA: el comprobante (o la factura a la que corrige, si es una nota) toca alguna sucursal del alcance, por las recepciones que sus renglones apuntan o por lo que se concilió contra ellas.
 *    Sin ninguna recepción ni conciliación todavía no es de ninguna sucursal (una factura cargada antes de recibir la mercadería): la ve quien la cargó (`registrado_por`; una nota, quien registró la nota o su
 *    factura; supuesto DEC-COM-117) y quien tiene alcance sobre «TODAS» (que no pasa por acá). DEC-COM-106 CONFIRMADA por el dueño (05/12/2026). Sin persona (`null`) falla cerrado. Al recibirse o conciliarse, pasa a regirse por la sucursal de la recepción.
 * Una lista vacía no alcanza a nada. `TODAS` no filtra y no llama a esta función.
 */
const lista = (ids: readonly string[]): RawBuilder<unknown> =>
  ids.length === 0 ? sql`'{}'::uuid[]` : sql`${[...ids]}::uuid[]`;

/** Verdadero cuando la imputación vigente de un gasto `c` NO cae toda en `ids` (hay una fila sin sucursal o de una sucursal ajena). */
function imputacionVigenteFueraDelAlcance(ids: readonly string[]): RawBuilder<boolean> {
  return sql<boolean>`exists (
    select 1 from (
      select ia.sucursal_id from imputacion_de_ajuste ia
       where ia.empresa_id = c.empresa_id and ia.comprobante_id = c.id
         and ia.ajuste_numero = (select max(a.numero) from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id)
      union all
      select i.sucursal_id from imputacion_de_comprobante i
       where i.empresa_id = c.empresa_id and i.comprobante_id = c.id
         and not exists (select 1 from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id)
    ) v
    where v.sucursal_id is null or v.sucursal_id <> all(${lista(ids)})
  )`;
}

/** Verdadero cuando la imputación vigente de un gasto `c` toca AL MENOS UNA sucursal de `ids` (la regla de VER, DEC-COM-177; misma que `alcanzaParaVerElGasto`). Las filas «sin sucursal» no cuentan. */
export function imputacionVigenteTocaElAlcance(ids: readonly string[]): RawBuilder<boolean> {
  return sql<boolean>`exists (
    select 1 from (
      select ia.sucursal_id from imputacion_de_ajuste ia
       where ia.empresa_id = c.empresa_id and ia.comprobante_id = c.id
         and ia.ajuste_numero = (select max(a.numero) from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id)
      union all
      select i.sucursal_id from imputacion_de_comprobante i
       where i.empresa_id = c.empresa_id and i.comprobante_id = c.id
         and not exists (select 1 from ajuste_de_imputacion a where a.empresa_id = c.empresa_id and a.comprobante_id = c.id)
    ) v
    where v.sucursal_id = any(${lista(ids)})
  )`;
}

/** Verdadero cuando el comprobante `c` (o la factura a la que corrige) no apunta a ninguna recepción ni se concilió contra una: todavía no es de ninguna sucursal. Una sola vez: la usan la visibilidad y la anulación (DEC-COM-165). */
export function sinRecepcionNiConciliacion(): RawBuilder<boolean> {
  return sql<boolean>`(not exists (select 1 from linea_de_comprobante lc
      where lc.empresa_id = c.empresa_id and lc.comprobante_id in (c.id, c.comprobante_asociado_id) and lc.recepcion_id is not null)
    and not exists (select 1 from asignacion_de_conciliacion ac
      where ac.empresa_id = c.empresa_id and ac.comprobante_id in (c.id, c.comprobante_asociado_id)))`;
}

/** Verdadero cuando el comprobante `c` (de mercadería o gasto) cae dentro de las sucursales `ids`. */
export function comprobanteEnElAlcance(
  ids: readonly string[],
  personaId: string | null,
): RawBuilder<boolean> {
  if (ids.length === 0) return sql<boolean>`false`;
  return sql<boolean>`(case when c.naturaleza = 'GASTO' then
      not ${imputacionVigenteFueraDelAlcance(ids)}
      and exists (select 1 from imputacion_de_comprobante i0 where i0.empresa_id = c.empresa_id and i0.comprobante_id = c.id)
    else (
      exists (select 1 from linea_de_comprobante lc
        join recepcion r on r.empresa_id = lc.empresa_id and r.id = lc.recepcion_id
        where lc.empresa_id = c.empresa_id and lc.comprobante_id in (c.id, c.comprobante_asociado_id)
          and r.sucursal_id = any(${lista(ids)}))
      or exists (select 1 from asignacion_de_conciliacion ac
        join recepcion r on r.empresa_id = ac.empresa_id and r.id = ac.recepcion_id
        where ac.empresa_id = c.empresa_id and ac.comprobante_id in (c.id, c.comprobante_asociado_id)
          and r.sucursal_id = any(${lista(ids)}))
      or (
        ${sinRecepcionNiConciliacion()}
        and ${personaId}::uuid is not null
        and (c.registrado_por = ${personaId}::uuid
          or exists (select 1 from comprobante_de_proveedor f
            where f.empresa_id = c.empresa_id and f.id = c.comprobante_asociado_id and f.registrado_por = ${personaId}::uuid))
      )
    ) end)`;
}

/**
 * Verdadero cuando la mercadería del comprobante `c` (o de la factura a la que corrige, si es una nota) toca alguna de las sucursales `ids` POR SUS RECEPCIONES O POR LO QUE SE CONCILIÓ contra ellas: lo
 * que tiene SUCURSAL. Un comprobante todavía sin recepción ni conciliación no es de ninguna sucursal y NO cae acá, aunque lo haya cargado quien mira (a diferencia de `comprobanteEnElAlcance`): solo
 * quien tiene alcance sobre «TODAS» (que no pasa por acá) lo ve. Es la regla de los documentos que cubren una diferencia (DEC-COM-064, dueño 06/12/2026; la misma de la anulación, AISL-1).
 * Una lista vacía no alcanza a nada.
 */
export function comprobanteConSucursalEnElAlcance(ids: readonly string[]): RawBuilder<boolean> {
  if (ids.length === 0) return sql<boolean>`false`;
  return sql<boolean>`(
      exists (select 1 from linea_de_comprobante lc
        join recepcion r on r.empresa_id = lc.empresa_id and r.id = lc.recepcion_id
        where lc.empresa_id = c.empresa_id and lc.comprobante_id in (c.id, c.comprobante_asociado_id)
          and r.sucursal_id = any(${lista(ids)}))
      or exists (select 1 from asignacion_de_conciliacion ac
        join recepcion r on r.empresa_id = ac.empresa_id and r.id = ac.recepcion_id
        where ac.empresa_id = c.empresa_id and ac.comprobante_id in (c.id, c.comprobante_asociado_id)
          and r.sucursal_id = any(${lista(ids)}))
    )`;
}
