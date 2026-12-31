import { sql, type Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { MOTIVOS_QUE_NO_SON_ANULACION } from "../../ventas/publico";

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
}>;

export interface LecturasParaRevisar {
  /** Las más nuevas primero. `antesDe` es el `id` de la última fila ya vista; devuelve como mucho `cuantas`. */
  pagina(
    empresa: EmpresaId,
    filtro: Readonly<{ sucursal: SucursalId; antesDe: string | null; cuantas: number }>,
  ): Promise<ExcepcionParaRevisar[]>;
}

type Fila = {
  id: string;
  tipo: TipoParaRevisar;
  actor: string | null;
  cuando: Date | string;
  detalle: string | null;
  ticket: number | null;
};

export function crearLecturasParaRevisar<DB>(db: Kysely<DB>): LecturasParaRevisar {
  return {
    async pagina(empresa, { sucursal, antesDe, cuantas }) {
      const controles = JSON.stringify(TIPO_DE_CADA_CONTROL);
      // Las acciones van escritas literales: así puede usarlas un índice parcial.
      const filas = await sql<Fila>`
        select a.id::text as id, x.tipo, a.actor_persona_id as actor, a.creado_en as cuando, x.detalle, x.ticket
          from auditoria_empresa a
         cross join lateral (
           select ${controles}::jsonb ->> (a.despues ->> 'control') as tipo, p.nombre as detalle, null::integer as ticket,
                  d.sucursal_id
             from movimiento_de_stock m
             join deposito d on d.empresa_id = m.empresa_id and d.id = m.deposito_id
             left join producto p on p.empresa_id = m.empresa_id and p.id = (a.despues ->> 'productoId')::uuid
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'movimiento_de_stock'
              and m.empresa_id = a.empresa_id and m.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), p.nombre, null, d.sucursal_id
             from orden_de_produccion o
             join deposito d on d.empresa_id = o.empresa_id and d.id = o.deposito_id
             left join producto p on p.empresa_id = o.empresa_id and p.id = (a.despues ->> 'productoId')::uuid
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'orden_de_produccion'
              and o.empresa_id = a.empresa_id and o.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), null, null, m.sucursal_id
             from movimiento_de_dinero m
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'movimiento_de_dinero'
              and m.empresa_id = a.empresa_id and m.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), null, null, c.sucursal_id
             from movimiento_caja m
             join sesion_caja s on s.empresa_id = m.empresa_id and s.id = m.sesion_id
             join caja c on c.empresa_id = s.empresa_id and c.id = s.caja_id
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'movimiento_caja'
              and m.empresa_id = a.empresa_id and m.id = a.entidad_id::uuid
           union all
           select ${controles}::jsonb ->> (a.despues ->> 'control'), null, t.numero, t.sucursal_id
             from ticket t
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'ticket'
              and t.empresa_id = a.empresa_id and t.id = a.entidad_id::uuid
           union all
           -- Un comprobante cargado a la cuenta por encima del límite: la sucursal va en el propio registro (se valida contra la pedida).
           select ${controles}::jsonb ->> (a.despues ->> 'control'), null, null, (a.despues ->> 'sucursalId')::uuid
            where a.accion = 'CONTROL_EXCEPCION' and a.entidad = 'comprobante_cargado_a_cuenta'
           union all
           select 'LIMITE_SUPERADO', null, t.numero, t.sucursal_id
             from ticket t
            where a.accion = 'cuenta_corriente.aprobar_exceso'
              and t.empresa_id = a.empresa_id and t.id = (a.despues ->> 'ticketId')::uuid
           union all
           select 'A_CUENTA_CORRIENTE', null, t.numero, t.sucursal_id
             from ticket t
            where a.accion = 'TICKET_ANULADO' and t.empresa_id = a.empresa_id and t.id = a.entidad_id::uuid
              and t.cargado_a_parte_id is not null
           union all
           select 'CUENTA_MOSTRADA', l.descripcion, null, c.sucursal_id
             from linea_cuenta l
             join cuenta_consumo c on c.empresa_id = l.empresa_id and c.id = l.cuenta_id
            where a.accion = 'LINEA_ANULADA' and l.empresa_id = a.empresa_id and l.id = a.entidad_id::uuid
              and coalesce(a.despues ->> 'motivo', '') <> all(${MOTIVOS_QUE_NO_SON_ANULACION}::text[])
              and exists (select 1 from cuenta_mostrada v
                           where v.empresa_id = l.empresa_id and v.cuenta_id = l.cuenta_id and v.mostrada_en < l.anulada_en)
           union all
           select 'CUENTA_MOSTRADA', c.etiqueta, null, c.sucursal_id
             from cuenta_consumo c
            where a.accion = 'CUENTA_ANULADA' and c.empresa_id = a.empresa_id and c.id = a.entidad_id::uuid
              and coalesce(a.despues ->> 'motivo', '') <> all(${MOTIVOS_QUE_NO_SON_ANULACION}::text[])
              and exists (select 1 from cuenta_mostrada v
                           where v.empresa_id = c.empresa_id and v.cuenta_id = c.id and v.mostrada_en < c.resuelta_en)
           union all
           -- Un cobro en efectivo pasado a otro medio (A-94 p.20 y A-112 p.23): el motivo es obligatorio al corregir.
           select 'MEDIO_CORREGIDO', r.motivo, null, r.sucursal_id
             from correccion_de_medio r
             join medio_de_pago p on p.empresa_id = r.empresa_id and p.id = r.medio_antes_id
            where a.accion = 'CORRECCION_DE_MEDIO_REGISTRADA' and r.empresa_id = a.empresa_id and r.id = a.entidad_id::uuid
              and p.tipo = 'EFECTIVO'
         ) x
         where a.empresa_id = ${empresa}
           and a.accion in ('CONTROL_EXCEPCION', 'cuenta_corriente.aprobar_exceso', 'TICKET_ANULADO', 'LINEA_ANULADA', 'CUENTA_ANULADA', 'CORRECCION_DE_MEDIO_REGISTRADA')
           and x.sucursal_id = ${sucursal} and x.tipo is not null
           and (${antesDe}::bigint is null or a.id < ${antesDe}::bigint)
         order by a.id desc
         limit ${cuantas}`.execute(db);
      return filas.rows.map((f) => ({
        id: f.id,
        tipo: f.tipo,
        actorPersonaId: f.actor,
        cuando: new Date(f.cuando),
        detalle: f.detalle,
        ticket: f.ticket === null ? null : Number(f.ticket),
      }));
    },
  };
}
