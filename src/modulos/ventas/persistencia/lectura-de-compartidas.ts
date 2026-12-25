import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { cuentaId, esUuid, lineaId, type CuentaId, type LineaId } from "../dominio/identificadores";
import type { VentasDb } from "./esquema";

/** Una línea que es (o viene de) una parte de un plato compartido: dónde quedó y si la venta de su cuenta sigue en pie. */
export type ParteDeCompartido = Readonly<{
  lineaId: LineaId;
  cuentaId: CuentaId;
  lineaEstado: string;
  cuentaEstado: string;
  /** `null` si la cuenta todavía no tiene ticket. */
  ticketEstado: string | null;
  controlaStock: boolean;
}>;

/** Un plato que se dividió compartido: la línea original y todo lo que quedó de sus partes (también las trasladadas después). */
export type PlatoCompartido = Readonly<{ raizId: LineaId; partes: readonly ParteDeCompartido[] }>;

/**
 * Para cada línea pedida que sea parte de un plato compartido, ese plato con todas sus partes. Se sube por `linea_copiada` hasta la copia COMPARTIDA y
 * desde su origen se baja por todas las copias. Filtra por empresa (y la RLS lo repite); las líneas que no son compartidas no figuran.
 */
export async function partesCompartidasDe(
  db: Kysely<VentasDb>,
  empresa: EmpresaId,
  ids: readonly LineaId[],
): Promise<ReadonlyMap<LineaId, PlatoCompartido>> {
  const validos = ids.filter((id) => esUuid(id));
  if (validos.length === 0) return new Map();
  const { rows } = await sql<{
    pedida: string;
    raiz: string;
    linea_id: string;
    cuenta_id: string;
    linea_estado: string;
    cuenta_estado: string;
    ticket_estado: string | null;
    controla_stock: boolean;
  }>`
    with recursive arriba (pedida, nodo, modo) as (
      select c.linea_nueva_id, c.linea_origen_id, c.modo from linea_copiada c
       where c.empresa_id = ${empresa} and c.linea_nueva_id in (${sql.join(validos)})
      union all
      select a.pedida, c.linea_origen_id, c.modo from arriba a
        join linea_copiada c on c.empresa_id = ${empresa} and c.linea_nueva_id = a.nodo
       where a.modo <> 'COMPARTIDA'
    ),
    raices as (select pedida, nodo as raiz from arriba where modo = 'COMPARTIDA'),
    abajo (raiz, nodo) as (
      select r.raiz, c.linea_nueva_id from (select distinct raiz from raices) r
        join linea_copiada c on c.empresa_id = ${empresa} and c.linea_origen_id = r.raiz
      union all
      select a.raiz, c.linea_nueva_id from abajo a
        join linea_copiada c on c.empresa_id = ${empresa} and c.linea_origen_id = a.nodo
    )
    select r.pedida, r.raiz, l.id as linea_id, l.cuenta_id, l.estado as linea_estado, l.controla_stock,
           q.estado as cuenta_estado, t.estado as ticket_estado
      from raices r
      join abajo a on a.raiz = r.raiz
      join linea_cuenta l on l.empresa_id = ${empresa} and l.id = a.nodo
      join cuenta_consumo q on q.empresa_id = ${empresa} and q.id = l.cuenta_id
      left join ticket t on t.empresa_id = ${empresa} and t.cuenta_id = q.id
     order by r.pedida, l.id
  `.execute(db);
  const porPedida = new Map<LineaId, { raizId: LineaId; partes: ParteDeCompartido[] }>();
  for (const f of rows) {
    const pedida = lineaId(f.pedida);
    const plato = porPedida.get(pedida) ?? { raizId: lineaId(f.raiz), partes: [] };
    plato.partes.push({
      lineaId: lineaId(f.linea_id),
      cuentaId: cuentaId(f.cuenta_id),
      lineaEstado: f.linea_estado,
      cuentaEstado: f.cuenta_estado,
      ticketEstado: f.ticket_estado,
      controlaStock: f.controla_stock,
    });
    porPedida.set(pedida, plato);
  }
  return porPedida;
}
