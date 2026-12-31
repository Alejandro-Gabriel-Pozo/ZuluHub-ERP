import { sql, type Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { VentasDb } from "./esquema";

/** Un renglón regalado: una línea a $ 0 de un ticket no anulado. */
export type CortesiaDelInforme = Readonly<{
  dia: string;
  cuando: Date;
  /** Quien agregó la línea; en una línea trasladada o dividida, quien agregó la original. */
  quien: string;
  ticket: number;
  producto: string;
  cantidad: string;
}>;

export type InformeDeCortesias = Readonly<{
  detalle: readonly CortesiaDelInforme[];
  porPersona: readonly Readonly<{ dia: string; quien: string; cortesias: number }>[];
}>;

/** Más que esto no se muestra: nunca una lista que parezca completa y no lo sea. */
export const TOPE_DE_CORTESIAS_DEL_INFORME = 2000;

export interface LecturasDeCortesias {
  /** `null`: hay más de `TOPE_DE_CORTESIAS_DEL_INFORME` en el período. */
  informeDeCortesias(
    empresa: EmpresaId,
    sucursal: SucursalId,
    desde: FechaCivil,
    hasta: FechaCivil,
  ): Promise<InformeDeCortesias | null>;
}

type Fila = Record<string, unknown>;

export function crearLecturasDeCortesias(db: Kysely<VentasDb>): LecturasDeCortesias {
  return {
    async informeDeCortesias(empresa, sucursal, desde, hasta) {
      // Del ejemplar VIGENTE (lo que una corrección sacó no se regaló). La persona es la de la línea ORIGEN de la cadena de copias: trasladar o dividir no es regalar.
      const filas = await sql<Fila>`
        with recursive regaladas as (
          select t.fecha_negocio::text as dia, t.emitido_en as cuando, t.numero as ticket, l.id as linea_id,
                 l.descripcion || coalesce(' ' || l.variante_nombre, '') as producto, el.cantidad::text as cantidad, l.posicion
            from ticket t
            join ticket_ejemplar e on e.empresa_id = t.empresa_id and e.ticket_id = t.id and e.numero_de_ejemplar = t.ejemplar_vigente
            join ejemplar_linea el on el.empresa_id = e.empresa_id and el.ejemplar_id = e.id
            join linea_cuenta l on l.empresa_id = el.empresa_id and l.id = el.linea_cuenta_id
           where t.empresa_id = ${empresa} and t.sucursal_id = ${sucursal} and t.estado <> 'ANULADO'
             and t.fecha_negocio between ${desde}::date and ${hasta}::date and l.precio_unitario = 0
        ), cadena (linea_id, nodo) as (
          select linea_id, linea_id from regaladas
          union all
          select c.linea_id, k.linea_origen_id from cadena c
            join linea_copiada k on k.empresa_id = ${empresa} and k.linea_nueva_id = c.nodo
        )
        select r.dia, r.cuando, r.ticket, r.producto, r.cantidad, o.creada_por as quien
          from regaladas r
          join cadena c on c.linea_id = r.linea_id
           and not exists (select 1 from linea_copiada k where k.empresa_id = ${empresa} and k.linea_nueva_id = c.nodo)
          join linea_cuenta o on o.empresa_id = ${empresa} and o.id = c.nodo
         order by r.cuando desc, r.ticket desc, r.posicion
         limit ${TOPE_DE_CORTESIAS_DEL_INFORME + 1}`.execute(db);
      if (filas.rows.length > TOPE_DE_CORTESIAS_DEL_INFORME) return null;
      const detalle = filas.rows.map((f) => ({
        dia: String(f["dia"]),
        cuando: new Date(f["cuando"] as string | Date),
        quien: String(f["quien"]),
        ticket: Number(f["ticket"]),
        producto: String(f["producto"]),
        cantidad: String(f["cantidad"]),
      }));
      // Se cuenta sobre las mismas filas del detalle: los dos bloques no pueden decir cosas distintas.
      const porPersona = new Map<string, { dia: string; quien: string; cortesias: number }>();
      for (const c of detalle) {
        const clave = `${c.dia} ${c.quien}`;
        const fila = porPersona.get(clave) ?? { dia: c.dia, quien: c.quien, cortesias: 0 };
        porPersona.set(clave, { ...fila, cortesias: fila.cortesias + 1 });
      }
      return {
        detalle,
        porPersona: [...porPersona.values()].sort(
          (a, b) => b.dia.localeCompare(a.dia) || a.quien.localeCompare(b.quien),
        ),
      };
    },
  };
}
