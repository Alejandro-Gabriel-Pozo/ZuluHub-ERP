import type { Kysely } from "kysely";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import {
  esUuidCanonico,
  type EmpresaId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import type { CuentaDelClienteDb } from "./esquema";

export type ComprobanteCargadoACuenta = Readonly<{
  empresa: EmpresaId;
  comprobanteId: string;
  importe: Importe;
  asientoId: string;
  cargadoPor: PersonaId;
  cargadoEn: Date;
}>;

/** La marca «este comprobante cargado a mano dejó su cargo en la cuenta» (0238): solo inserción, una por comprobante. */
export interface RepositorioDeComprobantesACuenta {
  /** El asiento del cargo de ese comprobante, o `null` si no dejó ninguno. */
  asientoDe(empresa: EmpresaId, comprobanteId: string): Promise<string | null>;
  insertar(marca: ComprobanteCargadoACuenta): Promise<void>;
}

export function crearRepositorioDeComprobantesACuenta(
  db: Kysely<CuentaDelClienteDb>,
): RepositorioDeComprobantesACuenta {
  return {
    async asientoDe(empresa, comprobanteId) {
      if (!esUuidCanonico(comprobanteId)) return null;
      const f = await db
        .selectFrom("comprobante_cargado_a_cuenta")
        .select("asiento_id")
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return f?.asiento_id ?? null;
    },

    async insertar(m) {
      await db
        .insertInto("comprobante_cargado_a_cuenta")
        .values({
          empresa_id: m.empresa,
          comprobante_id: m.comprobanteId,
          importe: importeATexto(m.importe),
          asiento_id: m.asientoId,
          cargado_por: m.cargadoPor,
          cargado_en: m.cargadoEn,
        })
        .execute();
    },
  };
}
