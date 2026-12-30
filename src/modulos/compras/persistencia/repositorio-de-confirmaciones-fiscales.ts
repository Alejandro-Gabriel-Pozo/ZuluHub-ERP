import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";

export type ConfirmacionFiscal = Readonly<{
  comprobanteId: string;
  condicionDeIva: string;
  creditoFiscal: string;
  /** El mes en que entra el crédito (`AAAA-MM-01`): el de la confirmación. */
  periodo: string;
  confirmadoPor: string;
}>;

export type AltaDeConfirmacionFiscal = Readonly<{
  comprobanteId: string;
  condicionDeIva: string;
  creditoFiscal: string;
  confirmadoPor: PersonaId;
  clave: string;
  huella: string;
}>;

/** Las confirmaciones de los datos fiscales de una factura (0335): solo alta y lectura; la factura no se toca. */
export interface RepositorioDeConfirmacionesFiscales {
  de(empresa: EmpresaId, comprobanteId: string): Promise<ConfirmacionFiscal | null>;
  /** `false` si ya había una confirmación de ese comprobante o esa clave. */
  insertar(empresa: EmpresaId, alta: AltaDeConfirmacionFiscal): Promise<boolean>;
}

export function crearRepositorioDeConfirmacionesFiscales(
  db: Kysely<ComprasDb>,
): RepositorioDeConfirmacionesFiscales {
  return {
    async de(empresa, comprobanteId) {
      const f = await db
        .selectFrom("confirmacion_fiscal_de_comprobante")
        .select([
          "comprobante_id",
          "condicion_de_iva",
          "credito_fiscal",
          "confirmado_por",
          sql<string>`periodo::text`.as("periodo"),
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            comprobanteId: f.comprobante_id,
            condicionDeIva: f.condicion_de_iva,
            creditoFiscal: f.credito_fiscal,
            periodo: f.periodo,
            confirmadoPor: f.confirmado_por,
          };
    },
    async insertar(empresa, alta) {
      const r = await db
        .insertInto("confirmacion_fiscal_de_comprobante")
        .values({
          empresa_id: empresa,
          comprobante_id: alta.comprobanteId,
          condicion_de_iva: alta.condicionDeIva,
          credito_fiscal: alta.creditoFiscal,
          confirmado_por: alta.confirmadoPor,
          clave_idempotencia: alta.clave,
          huella: alta.huella,
        })
        .onConflict((c) => c.doNothing())
        .executeTakeFirst();
      return (r.numInsertedOrUpdatedRows ?? 0n) > 0n;
    },
  };
}
