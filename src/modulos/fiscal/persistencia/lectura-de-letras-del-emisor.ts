import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { LetraDeComprobante } from "../dominio/comprobante-emitido";
import { letrasQuePuedeEmitirDeTexto } from "../dominio/letras-que-puede-emitir";
import type { FiscalDb } from "./tablas";

/**
 * Solo lectura: las letras que el emisor puede emitir EN UNA FECHA, según sus datos fiscales CONFIRMADOS que rigen ese día (el último `vigente_desde` hasta el fin del día en Argentina; con
 * la misma vigencia, el número mayor, como `versionVigente`). La consulta «Comprobantes de venta cargados» (CVC-2c) para validar la letra de lo que se transcribe del papel. Filtra por empresa
 * en la consulta y además la base aplica su RLS con el contexto firmado. `null` si no hay datos fiscales confirmados vigentes ese día o la condición no es válida (quien llama falla cerrado);
 * un error de la base sale como excepción.
 */
export type LecturaDeLetrasDelEmisor = Readonly<{
  letrasPermitidas(
    empresa: EmpresaId,
    emisorId: string,
    fecha: string,
  ): Promise<readonly LetraDeComprobante[] | null>;
}>;

export function crearLecturaDeLetrasDelEmisor(db: Kysely<FiscalDb>): LecturaDeLetrasDelEmisor {
  return {
    async letrasPermitidas(empresa, emisorId, fecha) {
      const fila = await db
        .selectFrom("datos_fiscales")
        .select("condicion_iva")
        .where("empresa_id", "=", empresa)
        .where("emisor_id", "=", emisorId)
        .where("estado", "=", "CONFIRMADA")
        .where(
          sql<boolean>`vigente_desde < (((${fecha}::date) + 1)::timestamp AT TIME ZONE ${ZONA_DE_ARGENTINA})`,
        )
        .orderBy("vigente_desde", "desc")
        .orderBy("numero", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila === undefined ? null : letrasQuePuedeEmitirDeTexto(fila.condicion_iva);
    },
  };
}
