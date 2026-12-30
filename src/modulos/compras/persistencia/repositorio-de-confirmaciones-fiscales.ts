import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { comprobanteEnElAlcance } from "./alcance-de-comprobantes";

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
export type ComprobanteSinConfirmar = Readonly<{
  comprobanteId: string;
  proveedor: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fecha: string | null;
  /** El IVA del papel: el que puede volverse crédito al confirmar. */
  iva: string;
}>;

export interface RepositorioDeConfirmacionesFiscales {
  de(empresa: EmpresaId, comprobanteId: string): Promise<ConfirmacionFiscal | null>;
  /** Los comprobantes vigentes cargados sin datos fiscales y todavía sin confirmar, los más viejos primero, solo los del alcance de quien pide. */
  pendientes(
    empresa: EmpresaId,
    sucursales: "TODAS" | readonly string[],
    personaId: string | null,
    limite: number,
  ): Promise<readonly ComprobanteSinConfirmar[]>;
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
    async pendientes(empresa, sucursales, personaId, limite) {
      if (sucursales !== "TODAS" && sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("comprobante_de_proveedor as c")
        .select([
          "c.id",
          "c.proveedor_razon_social",
          "c.tipo",
          "c.punto_de_venta",
          "c.numero",
          sql<string | null>`c.fecha_del_comprobante::text`.as("fecha"),
          sql<string>`c.iva::text`.as("iva"),
        ])
        .where("c.empresa_id", "=", empresa)
        .where("c.datos_fiscales_sin_confirmar", "=", true)
        .where("c.estado", "=", "REGISTRADO")
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("confirmacion_fiscal_de_comprobante as f")
                .select("f.comprobante_id")
                .whereRef("f.empresa_id", "=", "c.empresa_id")
                .whereRef("f.comprobante_id", "=", "c.id"),
            ),
          ),
        )
        .orderBy("c.fecha_del_comprobante")
        .orderBy("c.id")
        .limit(limite);
      if (sucursales !== "TODAS")
        consulta = consulta.where(comprobanteEnElAlcance(sucursales, personaId));
      const filas = await consulta.execute();
      return filas.map((f) => ({
        comprobanteId: f.id,
        proveedor: f.proveedor_razon_social,
        tipo: f.tipo,
        puntoDeVenta: f.punto_de_venta,
        numero: f.numero,
        fecha: f.fecha,
        iva: f.iva,
      }));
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
