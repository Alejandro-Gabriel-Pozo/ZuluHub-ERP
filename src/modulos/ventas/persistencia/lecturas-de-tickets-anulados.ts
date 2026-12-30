import { sql, type Kysely } from "kysely";
import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { cuentaId, lineaId, type CuentaId, type LineaId } from "../dominio/identificadores";
import type { VentasDb } from "./esquema";

/** Una línea que sigue vigente en la cuenta de un ticket anulado ese día. */
export type LineaDeTicketAnulado = Readonly<{
  ticketId: string;
  numero: number;
  cuentaId: CuentaId;
  lineaId: LineaId;
  producto: string;
}>;

export interface LecturasDeTicketsAnulados {
  /** Las líneas copiadas (las únicas que pueden venir de un plato compartido) de los tickets anulados en ese día de negocio de la sucursal, por número de ticket. */
  lineasCopiadasDeTicketsAnulados(
    empresa: EmpresaId,
    sucursal: SucursalId,
    fecha: FechaCivil,
  ): Promise<readonly LineaDeTicketAnulado[]>;
}

export function crearLecturasDeTicketsAnulados(db: Kysely<VentasDb>): LecturasDeTicketsAnulados {
  return {
    async lineasCopiadasDeTicketsAnulados(empresa, sucursal, fecha) {
      const { rows } = await sql<{
        ticket_id: string;
        numero: number;
        cuenta_id: string;
        linea_id: string;
        descripcion: string;
      }>`
        select t.id as ticket_id, t.numero, t.cuenta_id, l.id as linea_id, l.descripcion
          from ticket_correccion k
          join ticket t on t.empresa_id = k.empresa_id and t.id = k.ticket_id
          join linea_cuenta l on l.empresa_id = t.empresa_id and l.cuenta_id = t.cuenta_id and l.estado = 'VIGENTE'
         where k.empresa_id = ${empresa} and t.sucursal_id = ${sucursal} and k.tipo = 'ANULACION' and k.fecha_negocio = ${fecha}::date
           and exists (select 1 from linea_copiada c where c.empresa_id = l.empresa_id and c.linea_nueva_id = l.id)
         order by t.numero, l.posicion, l.id
      `.execute(db);
      return rows.map((f) => ({
        ticketId: f.ticket_id,
        numero: Number(f.numero),
        cuentaId: cuentaId(f.cuenta_id),
        lineaId: lineaId(f.linea_id),
        producto: f.descripcion,
      }));
    },
  };
}
