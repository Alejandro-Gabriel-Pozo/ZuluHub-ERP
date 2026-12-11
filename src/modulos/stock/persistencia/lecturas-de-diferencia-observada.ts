import { sql, type Kysely } from "kysely";
import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { PeriodoLeido, RecetaDelPeriodo } from "../dominio/diferencia-observada";
import {
  MOTIVO_CONSUMO_DE_TRANSFORMACION,
  MOTIVO_DE_CORRECCION_DE_RECEPCION,
  MOTIVO_DE_DEVOLUCION_A_PROVEEDOR,
  MOTIVO_DE_VENTA,
  MOTIVO_PRODUCTO_DE_TRANSFORMACION,
} from "../dominio/motivos";
import type { StockDb } from "./esquema";
import { esUuid } from "./filas";

/**
 * La lectura de la «diferencia observada» (PR-STK-OBS, DEC-STK-022): por cada (depósito, artículo) de la sucursal, los períodos entre conteos
 * aplicados consecutivos cuyo conteo de CIERRE cae (por fecha de negocio de la sucursal) entre `desde` y `hasta`, con lo que el libro dice que
 * pasó entre medio. SOLO LEE. Es UNA sentencia: con `read committed` cada sentencia ve una foto consistente, así que una venta o un conteo que se
 * registra mientras se lee no queda mitad adentro y mitad afuera (brief §7, prueba 8). La cuenta del faltante NO se hace acá (`dominio/
 * diferencia-observada.ts`); los decimales viajan como TEXTO (ADR-006).
 *
 * Clasificación por el motivo EFECTIVO del renglón (una anulación toma el del movimiento que anula; Padre, 10/12/2026): compras = compra,
 * devolución al proveedor y corrección de recepción; traspasos = transferencia; producción = producto de transformación; consumo = venta y
 * consumo de transformación; ajustes manuales = todo lo demás. Se excluyen los ajustes de los DOS conteos que limitan el período (el de apertura
 * ya está en la existencia inicial; el de cierre es la diferencia que se mira).
 */

export type FiltroDeDiferenciaObservada = Readonly<{
  alcance: AlcanceDeSucursales;
  sucursalId: string;
  depositoId?: string | undefined;
  desde: FechaCivil;
  hasta: FechaCivil;
}>;

/** Un (depósito, artículo) de la sucursal con sus períodos en orden cronológico (vacío si no tiene dos conteos aplicados en el rango). */
export type FilaLeidaDeDiferencia = Readonly<{
  depositoId: string;
  articuloId: string;
  productoId: string;
  nombre: string;
  nombreClave: string;
  unidadId: string;
  periodos: readonly PeriodoLeido[];
}>;

export interface LecturasDeDiferenciaObservada {
  /** Las filas de la sucursal (o del depósito pedido). Sin sucursal en el alcance, o con un id mal formado, nada. */
  filas(empresa: EmpresaId, filtro: FiltroDeDiferenciaObservada): Promise<FilaLeidaDeDiferencia[]>;
}

const COMPRAS = [
  "COMPRA",
  MOTIVO_DE_DEVOLUCION_A_PROVEEDOR,
  MOTIVO_DE_CORRECCION_DE_RECEPCION,
] as const;
const TRASPASOS = ["TRANSFERENCIA"] as const;
const PRODUCCION = [MOTIVO_PRODUCTO_DE_TRANSFORMACION] as const;
const CONSUMO = [MOTIVO_DE_VENTA, MOTIVO_CONSUMO_DE_TRANSFORMACION] as const;
const CLASIFICADOS = [...COMPRAS, ...TRASPASOS, ...PRODUCCION, ...CONSUMO];

const lista = (valores: readonly string[]) => sql.join(valores.map((v) => sql`${v}`));

type PeriodoJson = Readonly<{
  desde: string;
  hasta: string;
  fechaDesde: string;
  fechaHasta: string;
  existenciaInicial: string;
  compras: string;
  traspasos: string;
  produccion: string;
  consumo: string;
  ajustes: string;
  existenciaALaHora: string;
  contada: string;
  costoUnitario: string | null;
  consumoSinReceta: boolean;
  recetas: readonly Readonly<{
    composicionId: string;
    productoId: string;
    cantidad: string | null;
    unidadId: string | null;
  }>[];
}>;

function fechaLeida(texto: string): FechaCivil {
  const r = fechaCivilDesdeTexto(texto);
  // La base devuelve `date::text` (AAAA-MM-DD): otra forma es un defecto, no un dato (ADR-004).
  if (!r.ok) throw new Error(`diferencia observada: fecha de negocio inesperada (${texto})`);
  return r.valor;
}

function periodoLeido(p: PeriodoJson): PeriodoLeido {
  return {
    desde: new Date(p.desde),
    hasta: new Date(p.hasta),
    fechaDesde: fechaLeida(p.fechaDesde),
    fechaHasta: fechaLeida(p.fechaHasta),
    existenciaInicial: p.existenciaInicial,
    comprasNetas: p.compras,
    traspasosNetos: p.traspasos,
    produccionNeta: p.produccion,
    consumoNeto: p.consumo,
    ajustesManualesNetos: p.ajustes,
    existenciaALaHora: p.existenciaALaHora,
    contadaFinal: p.contada,
    costoUnitario: p.costoUnitario,
    consumoSinReceta: p.consumoSinReceta,
    // Una versión donde el artículo no figura UNA vez como componente directo (va por un elaborado intermedio, o dos veces) no tiene cantidad
    // declarada que comparar: queda afuera de la «receta real» (el dominio lo trata como otra receta).
    recetas: p.recetas.map((r): RecetaDelPeriodo => ({
      composicionId: r.composicionId,
      productoId: r.productoId,
      cantidad: r.cantidad,
      unidadId: r.unidadId,
    })),
  };
}

export function crearLecturasDeDiferenciaObservada(
  db: Kysely<StockDb>,
): LecturasDeDiferenciaObservada {
  return {
    async filas(empresa, filtro) {
      if (filtro.alcance !== "TODAS" && !filtro.alcance.some((s) => s === filtro.sucursalId)) {
        return [];
      }
      if (!esUuid(filtro.sucursalId)) return [];
      if (filtro.depositoId !== undefined && !esUuid(filtro.depositoId)) return [];
      const { rows } = await sql<{
        deposito_id: string;
        articulo_id: string;
        producto_id: string;
        nombre: string;
        nombre_clave: string;
        unidad_de_stock_id: string;
        periodos: PeriodoJson[];
      }>`
        with dep as (
          select d.id, d.sucursal_id
            from deposito d
           where d.empresa_id = ${empresa} and d.sucursal_id = ${filtro.sucursalId}::uuid
             ${filtro.depositoId === undefined ? sql`` : sql`and d.id = ${filtro.depositoId}::uuid`}
        ),
        dif as (
          select f.deposito_id, cd.articulo_id, cd.conteo_id, cd.contada, cd.contado_en, cd.existencia_a_la_hora,
                 f.resuelto_en, public.fecha_de_negocio_de(${empresa}, dep.sucursal_id, cd.contado_en) as fecha,
                 lag(cd.conteo_id) over w as a_conteo_id,
                 lag(cd.contada - cd.marcado) over w as a_inicial,
                 lag(cd.contado_en) over w as a_contado_en,
                 lag(public.fecha_de_negocio_de(${empresa}, dep.sucursal_id, cd.contado_en)) over w as a_fecha
            from conteo_diferencia cd
            join conteo_fisico f
              on f.empresa_id = cd.empresa_id and f.id = cd.conteo_id and f.estado = 'APLICADO'
            join dep on dep.id = f.deposito_id
           where cd.empresa_id = ${empresa}
          window w as (partition by f.deposito_id, cd.articulo_id order by cd.contado_en, f.resuelto_en, cd.conteo_id)
        ),
        per as (
          select * from dif
           where a_conteo_id is not null and fecha between ${filtro.desde}::date and ${filtro.hasta}::date
        ),
        mov as (
          select per.deposito_id, per.articulo_id, per.conteo_id, r.cantidad, r.composicion_id,
                 coalesce(case when m.clase = 'ANULACION' then o.motivo else m.motivo end, '') as motivo
            from per
            join renglon_de_movimiento r
              on r.empresa_id = ${empresa} and r.articulo_id = per.articulo_id and r.deposito_id = per.deposito_id
             and r.hecho_en > per.a_contado_en and r.hecho_en <= per.contado_en
            join movimiento_de_stock m on m.empresa_id = r.empresa_id and m.id = r.movimiento_id
            left join movimiento_de_stock o on o.empresa_id = m.empresa_id and o.id = m.anula_a
           where not (
             coalesce(o.clase, m.clase) = 'AJUSTE_POR_CONTEO'
             and coalesce(o.conteo_id, m.conteo_id) in (per.conteo_id, per.a_conteo_id)
           )
        ),
        sumas as (
          select deposito_id, articulo_id, conteo_id,
                 coalesce(sum(cantidad) filter (where motivo in (${lista(COMPRAS)})), 0) as compras,
                 coalesce(sum(cantidad) filter (where motivo in (${lista(TRASPASOS)})), 0) as traspasos,
                 coalesce(sum(cantidad) filter (where motivo in (${lista(PRODUCCION)})), 0) as produccion,
                 coalesce(sum(cantidad) filter (where motivo in (${lista(CONSUMO)})), 0) as consumo,
                 coalesce(sum(cantidad) filter (where motivo not in (${lista(CLASIFICADOS)})), 0) as ajustes,
                 coalesce(bool_or(composicion_id is null and motivo in (${lista(CONSUMO)})), false) as sin_receta
            from mov
           group by deposito_id, articulo_id, conteo_id
        ),
        recetas as (
          select x.deposito_id, x.articulo_id, x.conteo_id,
                 jsonb_agg(
                   jsonb_build_object('composicionId', c.id, 'productoId', c.producto_id, 'cantidad', k.cantidad, 'unidadId', k.unidad_id)
                   order by c.producto_id, c.id
                 ) as recetas
            from (
              select distinct deposito_id, articulo_id, conteo_id, composicion_id
                from mov
               where composicion_id is not null and motivo in (${lista(CONSUMO)})
            ) x
            join composicion c on c.empresa_id = ${empresa} and c.id = x.composicion_id
            cross join lateral (
              select case when count(*) = 1 then min(cc.cantidad::text) end as cantidad,
                     case when count(*) = 1 then min(cc.unidad_id::text) end as unidad_id
                from componente_de_composicion cc
               where cc.empresa_id = ${empresa} and cc.composicion_id = c.id and cc.articulo_id = x.articulo_id
            ) k
           group by x.deposito_id, x.articulo_id, x.conteo_id
        ),
        periodos as (
          select per.deposito_id, per.articulo_id,
                 jsonb_agg(
                   jsonb_build_object(
                     'desde', per.a_contado_en, 'hasta', per.contado_en,
                     'fechaDesde', per.a_fecha::text, 'fechaHasta', per.fecha::text,
                     'existenciaInicial', per.a_inicial::text,
                     'compras', coalesce(s.compras, 0)::text, 'traspasos', coalesce(s.traspasos, 0)::text,
                     'produccion', coalesce(s.produccion, 0)::text, 'consumo', coalesce(s.consumo, 0)::text,
                     'ajustes', coalesce(s.ajustes, 0)::text,
                     'existenciaALaHora', per.existencia_a_la_hora::text, 'contada', per.contada::text,
                     'costoUnitario', (
                       select cr.costo_unitario::text
                         from movimiento_de_stock m
                         join renglon_de_movimiento r on r.empresa_id = m.empresa_id and r.movimiento_id = m.id
                         join costo_de_renglon cr
                           on cr.empresa_id = r.empresa_id and cr.movimiento_id = r.movimiento_id and cr.numero = r.numero
                        where m.empresa_id = ${empresa} and m.clase = 'AJUSTE_POR_CONTEO' and m.conteo_id = per.conteo_id
                          and r.articulo_id = per.articulo_id and r.deposito_id = per.deposito_id and cr.estado = 'DEFINITIVO'
                        order by m.registrado_en, m.id, r.numero
                        limit 1
                     ),
                     'consumoSinReceta', coalesce(s.sin_receta, false),
                     'recetas', coalesce(rc.recetas, '[]'::jsonb)
                   )
                   order by per.contado_en, per.resuelto_en, per.conteo_id
                 ) as periodos
            from per
            left join sumas s
              on s.deposito_id = per.deposito_id and s.articulo_id = per.articulo_id and s.conteo_id = per.conteo_id
            left join recetas rc
              on rc.deposito_id = per.deposito_id and rc.articulo_id = per.articulo_id and rc.conteo_id = per.conteo_id
           group by per.deposito_id, per.articulo_id
        ),
        pares as (
          select s.deposito_id, s.articulo_id
            from saldo_de_stock s join dep on dep.id = s.deposito_id
           where s.empresa_id = ${empresa}
          union
          select deposito_id, articulo_id from dif
        )
        select pa.deposito_id, pa.articulo_id, a.producto_id, p.nombre, p.nombre_clave, a.unidad_de_stock_id,
               coalesce(pe.periodos, '[]'::jsonb) as periodos
          from pares pa
          join articulo_de_stock a on a.empresa_id = ${empresa} and a.id = pa.articulo_id
          join producto p on p.empresa_id = a.empresa_id and p.id = a.producto_id
          left join periodos pe on pe.deposito_id = pa.deposito_id and pe.articulo_id = pa.articulo_id
         order by p.nombre_clave, pa.articulo_id, pa.deposito_id`.execute(db);
      return rows.map((f) => ({
        depositoId: f.deposito_id,
        articuloId: f.articulo_id,
        productoId: f.producto_id,
        nombre: f.nombre,
        nombreClave: f.nombre_clave,
        unidadId: f.unidad_de_stock_id,
        periodos: f.periodos.map(periodoLeido),
      }));
    },
  };
}
