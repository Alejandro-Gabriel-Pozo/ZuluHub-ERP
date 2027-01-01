import { sql, type Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { MOTIVOS_QUE_NO_SON_ANULACION } from "../../ventas/publico";
import { CONTROL_DE_FACTURA_SIN_CARGAR } from "../../../capacidades/controles/excepcion-de-factura-sin-cargar";

/**
 * «Para revisar» (dueño 29/12/2026, acta A-94 puntos 15, 19 y 20): las excepciones que ya quedan en la auditoría, de una sucursal. SOLO LEE:
 * no guarda copia; cada fila es un registro de `auditoria_empresa`, y la sucursal sale del documento que ese registro nombra.
 * Una excepción sin sucursal resoluble no se muestra (nace cerrado: no se puede comprobar el alcance).
 */
export const TIPOS_PARA_REVISAR = [
  "STOCK_NEGATIVO",
  "LOTE_VENCIDO",
  "EFECTIVO_NEGATIVO",
  "SIN_IDENTIFICAR",
  "LIMITE_SUPERADO",
  "A_CUENTA_CORRIENTE",
  "CUENTA_MOSTRADA",
  "MEDIO_CORREGIDO",
  "FACTURA_SIN_CARGAR",
] as const;
export type TipoParaRevisar = (typeof TIPOS_PARA_REVISAR)[number];

/** A qué tipo va cada control de `CONTROL_EXCEPCION`. Todo control del catálogo tiene que estar acá (lo fija una prueba). */
export const TIPO_DE_CADA_CONTROL = {
  "stock.existencia_negativa": "STOCK_NEGATIVO",
  "stock.lote_vencido": "LOTE_VENCIDO",
  "caja.efectivo_negativo": "EFECTIVO_NEGATIVO",
  "caja.ingreso_sin_identificar": "SIN_IDENTIFICAR",
  "caja.salida_sin_identificar": "SIN_IDENTIFICAR",
  "ventas.cobro_de_ticket_sin_identificar": "SIN_IDENTIFICAR",
  "ventas.limite_de_credito": "LIMITE_SUPERADO",
} as const satisfies Record<string, TipoParaRevisar>;

/** El número de un registro de auditoría (cursor de la lista y clave de una revisión): entero positivo que entra en `bigint`. */
export const FORMA_DEL_NUMERO_DE_AUDITORIA = /^[1-9][0-9]{0,17}$/;

export type ComprobanteDeLaExcepcion = Readonly<{
  tipo: string;
  puntoDeVenta: number;
  numero: number;
}>;

export type ExcepcionParaRevisar = Readonly<{
  /** El número del registro de auditoría: orden estable, cursor de la página y clave de la revisión. */
  id: string;
  tipo: TipoParaRevisar;
  /** `null`: lo hizo el sistema o una carga. */
  actorPersonaId: string | null;
  cuando: Date;
  /** El producto o la línea, si el registro nombra uno. */
  detalle: string | null;
  /** El número de ticket, si la excepción es de un ticket. */
  ticket: number | null;
  /** En pesos, texto decimal: el del movimiento de plata, o cuánto se pasó del límite. */
  importe: string | null;
  /** Cuál es el comprobante cargado a cuenta, si la excepción es de uno. Sin datos del cliente. */
  comprobante: ComprobanteDeLaExcepcion | null;
  /** La última marca o desmarca: `0` si nadie la tocó. Impar = revisada. */
  numeroDeRevision: number;
  /** Quién la marcó, si está revisada. */
  revisadaPor: string | null;
}>;

export interface LecturasParaRevisar {
  /** Las más nuevas primero. `antesDe` es el `id` de la última fila ya vista; devuelve como mucho `cuantas`. */
  pagina(
    empresa: EmpresaId,
    filtro: Readonly<{ sucursal: SucursalId; antesDe: string | null; cuantas: number }>,
  ): Promise<ExcepcionParaRevisar[]>;
  /** Quién hizo cada una de las que nadie marcó (las más nuevas, hasta `tope`): para contarlas. */
  actoresSinRevisar(
    empresa: EmpresaId,
    sucursal: SucursalId,
    tope: number,
  ): Promise<(string | null)[]>;
  /** Una sola, con la misma regla que la lista: `null` si no es una excepción de esa sucursal de esa empresa. */
  una(empresa: EmpresaId, sucursal: SucursalId, id: string): Promise<ExcepcionParaRevisar | null>;
}

type Fila = {
  id: string;
  tipo: TipoParaRevisar;
  actor: string | null;
  cuando: Date | string;
  detalle: string | null;
  ticket: number | null;
  importe: string | null;
  comprobante_tipo: string | null;
  comprobante_punto: number | null;
  comprobante_numero: number | null;
  numero: number | null;
  revisada_por: string | null;
};

export function crearLecturasParaRevisar<DB>(db: Kysely<DB>): LecturasParaRevisar {
  async function leer(
    empresa: EmpresaId,
    sucursal: SucursalId,
    {
      id,
      antesDe,
      cuantas,
      soloSinRevisar = false,
    }: Readonly<{
      id: string | null;
      antesDe: string | null;
      cuantas: number;
      soloSinRevisar?: boolean;
    }>,
  ): Promise<ExcepcionParaRevisar[]> {
    const controles = JSON.stringify(TIPO_DE_CADA_CONTROL);
    // Las acciones van escritas literales: así puede usarlas un índice parcial.
    const filas = await sql<Fila>`
        select a.id::text as id, x.tipo, a.actor_persona_id as actor, a.creado_en as cuando, x.detalle, x.ticket, x.importe,
               coalesce(cv.tipo, fe.tipo_comprobante) as comprobante_tipo, coalesce(pv.numero, fe.punto_de_venta_numero) as comprobante_punto,
               coalesce(cv.numero, fe.numero) as comprobante_numero,
               v.numero, case when v.revisada then v.hecha_por end as revisada_por
          from auditoria_empresa a
         cross join lateral (
           select ${controles}::jsonb ->> (a.despues ->> 'control') as tipo, p.nombre as detalle, null::integer as ticket,
                  d.sucursal_id, null::text as importe
             from movimiento_de_stock m
             join deposito d on d.empresa_id = m.empresa_id and d.id = m.deposito_id
             left join producto p on p.empresa_id = m.empresa_id and p.id = (a.despues ->> 'productoId')::uuid
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'movimiento_de_stock'
              and m.empresa_id = a.empresa_id and m.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), p.nombre, null, d.sucursal_id, null
             from orden_de_produccion o
             join deposito d on d.empresa_id = o.empresa_id and d.id = o.deposito_id
             left join producto p on p.empresa_id = o.empresa_id and p.id = (a.despues ->> 'productoId')::uuid
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'orden_de_produccion'
              and o.empresa_id = a.empresa_id and o.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), c.nombre, null, m.sucursal_id, m.importe::text
             from movimiento_de_dinero m
             join sesion_caja s on s.empresa_id = m.empresa_id and s.id = m.sesion_id
             join caja c on c.empresa_id = s.empresa_id and c.id = s.caja_id
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'movimiento_de_dinero'
              and m.empresa_id = a.empresa_id and m.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), c.nombre, null, c.sucursal_id, abs(m.importe)::text
             from movimiento_caja m
             join sesion_caja s on s.empresa_id = m.empresa_id and s.id = m.sesion_id
             join caja c on c.empresa_id = s.empresa_id and c.id = s.caja_id
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'movimiento_caja'
              and m.empresa_id = a.empresa_id and m.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), null, t.numero, t.sucursal_id, a.despues ->> 'exceso'
             from ticket t
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'ticket'
              and t.empresa_id = a.empresa_id and t.id = a.entidad_id::uuid
           union all
           -- Un comprobante cargado a la cuenta por encima del límite: la sucursal va en el propio registro (se valida contra la pedida).
           select ${controles}::jsonb ->> (a.despues ->> 'control'), null, null, (a.despues ->> 'sucursalId')::uuid, a.despues ->> 'exceso'
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'comprobante_cargado_a_cuenta'
           union all
           -- El detalle es POR QUÉ no se cargó (el último error de la carga, solo los códigos que la pantalla sabe nombrar).
           select 'FACTURA_SIN_CARGAR',
                  (select case when t.ultimo_error in ('CLIENTE_SIN_CUENTA_HABILITADA', 'CUENTA_SUSPENDIDA', 'SIN_PERMISO', 'ACTOR_SIN_ACCESO', 'SUCURSAL_FUERA_DE_ALCANCE', 'DATOS_INVALIDOS') then t.ultimo_error end
                     from trabajo t
                    where t.empresa_id = f.empresa_id and t.tipo = 'cuenta_corriente.cargar_factura' and t.ultimo_error is not null
                      and t.datos ->> 'comprobanteId' = f.id::text
                    order by t.actualizado_en desc limit 1),
                  null, f.sucursal_id, coalesce(f.importe_a_cuenta, f.total)::text
             from comprobante f
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'comprobante'
              and f.empresa_id = a.empresa_id and f.id = a.entidad_id::uuid
              and a.despues ->> 'control' = ${CONTROL_DE_FACTURA_SIN_CARGAR}
              and not exists (select 1 from factura_cargada_a_cuenta m where m.empresa_id = f.empresa_id and m.comprobante_id = f.id)
              -- Acreditada entera con notas de crédito autorizadas: ya no hay nada que cargar (es la salida cuando quien la emitió no puede).
              and f.total > coalesce((select sum(n.total) from comprobante n
                    where n.empresa_id = f.empresa_id and n.comprobante_asociado_id = f.id and n.estado = 'AUTORIZADO'
                      and n.tipo_comprobante in ('NOTA_CREDITO_A', 'NOTA_CREDITO_B', 'NOTA_CREDITO_C')), 0)
           union all
           select 'LIMITE_SUPERADO', null, t.numero, t.sucursal_id, a.despues ->> 'exceso'
             from ticket t
            where a.accion = 'cuenta_corriente.aprobar_exceso'
              and t.empresa_id = a.empresa_id and t.id = (a.despues ->> 'ticketId')::uuid
           union all
           select 'A_CUENTA_CORRIENTE', null, t.numero, t.sucursal_id, t.total::text
             from ticket t
            where a.accion = 'TICKET_ANULADO' and t.empresa_id = a.empresa_id and t.id = a.entidad_id::uuid
              and t.cargado_a_parte_id is not null
           union all
           select 'CUENTA_MOSTRADA', l.descripcion, null, c.sucursal_id, null
             from linea_cuenta l
             join cuenta_consumo c on c.empresa_id = l.empresa_id and c.id = l.cuenta_id
            where a.accion = 'LINEA_ANULADA' and l.empresa_id = a.empresa_id and l.id = a.entidad_id::uuid
              and coalesce(a.despues ->> 'motivo', '') <> all(${MOTIVOS_QUE_NO_SON_ANULACION}::text[])
              and exists (select 1 from cuenta_mostrada v
                           where v.empresa_id = l.empresa_id and v.cuenta_id = l.cuenta_id and v.mostrada_en < l.anulada_en)
           union all
           select 'CUENTA_MOSTRADA', c.etiqueta, null, c.sucursal_id, null
             from cuenta_consumo c
            where a.accion = 'CUENTA_ANULADA' and c.empresa_id = a.empresa_id and c.id = a.entidad_id::uuid
              and coalesce(a.despues ->> 'motivo', '') <> all(${MOTIVOS_QUE_NO_SON_ANULACION}::text[])
              and exists (select 1 from cuenta_mostrada v
                           where v.empresa_id = c.empresa_id and v.cuenta_id = c.id and v.mostrada_en < c.resuelta_en)
           union all
           -- Un cobro en efectivo pasado a otro medio (A-94 p.20 y A-112 p.23): el motivo es obligatorio al corregir.
           select 'MEDIO_CORREGIDO', r.motivo, null, r.sucursal_id, null
             from correccion_de_medio r
             join medio_de_pago p on p.empresa_id = r.empresa_id and p.id = r.medio_antes_id
            where a.accion = 'CORRECCION_DE_MEDIO_REGISTRADA' and r.empresa_id = a.empresa_id and r.id = a.entidad_id::uuid
              and p.tipo = 'EFECTIVO'
         ) x
          -- Cuál es el comprobante (también si después se anuló: el exceso ocurrió igual). El id se convierte solo en sus filas.
          left join comprobante_de_venta_cargado cv
            on cv.empresa_id = a.empresa_id
           and cv.id = case when a.entidad = 'comprobante_cargado_a_cuenta' then a.entidad_id::uuid end
          left join punto_de_venta_externo pv on pv.empresa_id = cv.empresa_id and pv.id = cv.punto_de_venta_externo_id
          left join comprobante fe
            on fe.empresa_id = a.empresa_id
           and fe.id = case when a.entidad = 'comprobante' then a.entidad_id::uuid end
          left join lateral (
            select r.numero, r.revisada, r.hecha_por from revision_de_excepcion r
             where r.empresa_id = a.empresa_id and r.auditoria_id = a.id
             order by r.numero desc limit 1
          ) v on true
         where a.empresa_id = ${empresa}
           and a.accion in ('CONTROL_EXCEPCION', 'cuenta_corriente.aprobar_exceso', 'TICKET_ANULADO', 'LINEA_ANULADA', 'CUENTA_ANULADA', 'CORRECCION_DE_MEDIO_REGISTRADA')
           and x.sucursal_id = ${sucursal} and x.tipo is not null
           and (${antesDe}::bigint is null or a.id < ${antesDe}::bigint)
           and (${id}::bigint is null or a.id = ${id}::bigint)
           and (not ${soloSinRevisar}::boolean or v.revisada is not true)
         order by a.id desc
         limit ${cuantas}`.execute(db);
    return filas.rows.map((f) => ({
      id: f.id,
      tipo: f.tipo,
      actorPersonaId: f.actor,
      cuando: new Date(f.cuando),
      detalle: f.detalle,
      ticket: f.ticket === null ? null : Number(f.ticket),
      importe: f.importe,
      comprobante:
        f.comprobante_tipo === null || f.comprobante_punto === null || f.comprobante_numero === null
          ? null
          : {
              tipo: f.comprobante_tipo,
              puntoDeVenta: Number(f.comprobante_punto),
              numero: Number(f.comprobante_numero),
            },
      numeroDeRevision: f.numero === null ? 0 : Number(f.numero),
      revisadaPor: f.revisada_por,
    }));
  }
  return {
    pagina: (empresa, { sucursal, antesDe, cuantas }) =>
      leer(empresa, sucursal, { id: null, antesDe, cuantas }),
    actoresSinRevisar: async (empresa, sucursal, tope) =>
      (
        await leer(empresa, sucursal, {
          id: null,
          antesDe: null,
          cuantas: tope,
          soloSinRevisar: true,
        })
      ).map((f) => f.actorPersonaId),
    una: async (empresa, sucursal, id) =>
      (await leer(empresa, sucursal, { id, antesDe: null, cuantas: 1 }))[0] ?? null,
  };
}
