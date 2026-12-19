import type { Kysely } from "kysely";
import { sql } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  esUuidCanonico,
  type EmpresaId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import type { CuentaDelClienteDb } from "./esquema";

export type FacturaCargadaNueva = Readonly<{
  empresa: EmpresaId;
  comprobanteId: string;
  importe: Importe;
  asientoId: string;
  cargadaPor: PersonaId;
  cargadaEn: Date;
}>;

export type FacturaCargadaGuardada = Readonly<{
  comprobanteId: string;
  resultado: "CARGADA" | "SIN_EFECTO";
  importe: Importe;
  asientoId: string | null;
}>;

/**
 * Persistencia de la marca «esta factura ya se cargó a la cuenta del cliente» (0209, A): solo inserción (disparadores de la base, también para el dueño). Todo filtra por la empresa. La única por
 * (empresa, comprobante) es el árbitro de dos cargas a la vez: una inserta y la otra choca. Solo escribe la marca CARGADA: la SIN_EFECTO existe en la base para condiciones que no cambian y todavía
 * nadie la escribe (el barrido ni siquiera encola lo que no se puede cargar).
 */
export interface RepositorioDeFacturasCargadas {
  /** La marca de esa factura, si la hay. */
  deLaFactura(empresa: EmpresaId, comprobanteId: string): Promise<FacturaCargadaGuardada | null>;
  /** De esos comprobantes, los que ya tienen marca (CARGADA o SIN_EFECTO), en minúscula. */
  yaMarcadas(empresa: EmpresaId, comprobanteIds: readonly string[]): Promise<ReadonlySet<string>>;
  insertarCargada(nueva: FacturaCargadaNueva): Promise<void>;
}

export function crearRepositorioDeFacturasCargadas(
  db: Kysely<CuentaDelClienteDb>,
): RepositorioDeFacturasCargadas {
  return {
    async deLaFactura(empresa, comprobanteId) {
      if (!esUuidCanonico(comprobanteId)) return null;
      const f = await db
        .selectFrom("factura_cargada_a_cuenta")
        .select([
          "comprobante_id",
          "resultado",
          "asiento_id",
          sql<string>`importe::text`.as("importe"),
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "=", comprobanteId)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            comprobanteId: f.comprobante_id,
            resultado: f.resultado,
            importe: importeDesdeTexto(ARS, f.importe),
            asientoId: f.asiento_id,
          };
    },

    async yaMarcadas(empresa, comprobanteIds) {
      const validos = comprobanteIds.filter(esUuidCanonico);
      if (validos.length === 0) return new Set();
      const filas = await db
        .selectFrom("factura_cargada_a_cuenta")
        .select("comprobante_id")
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "in", validos)
        .execute();
      return new Set(filas.map((f) => f.comprobante_id.toLowerCase()));
    },

    async insertarCargada(nueva) {
      await db
        .insertInto("factura_cargada_a_cuenta")
        .values({
          empresa_id: nueva.empresa,
          comprobante_id: nueva.comprobanteId,
          resultado: "CARGADA",
          motivo_sin_efecto: null,
          importe: importeATexto(nueva.importe),
          asiento_id: nueva.asientoId,
          cargada_por: nueva.cargadaPor,
          cargada_en: nueva.cargadaEn,
        })
        .execute();
    },
  };
}
