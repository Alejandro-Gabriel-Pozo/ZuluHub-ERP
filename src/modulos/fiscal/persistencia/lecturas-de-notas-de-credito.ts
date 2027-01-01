import { sql, type Kysely } from "kysely";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { moneda } from "../../../primitivas/dinero/moneda";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { personaId } from "../../../primitivas/identificadores/marca";
import { claseDeComprobante } from "../dominio/comprobante-emitido";
import {
  ESTADOS_DE_COMPROBANTE_ARCA,
  type EstadoDeComprobanteArca,
} from "../dominio/estados-de-comprobante";
import { comprobanteId, esUuid, type ComprobanteId } from "../dominio/identificadores";
import { deLaLista, tipoDeComprobanteDeLaBase } from "./ayudas-de-repositorio";
import type { FiscalDb } from "./tablas";

/** Una nota de crédito como la necesita quien aplica su efecto sobre la cuenta de un cliente (C1). */
export type NotaDeCreditoParaAplicar = Readonly<{
  id: ComprobanteId;
  estado: EstadoDeComprobanteArca;
  total: Importe;
  /** La factura (o nota de débito) que corrige; `null` si no cita ninguna. */
  asociadoId: ComprobanteId | null;
  /** La persona que la emitió (el comprobante la guarda): el actor de lo que se asienta por ella. */
  emitidaPor: PersonaId;
}>;

/** Una nota AUTORIZADA de la página del barrido, con el cursor para pedir la siguiente. */
export type NotaAutorizada = Readonly<{ id: string; cursor: string }>;

/**
 * Lecturas de solo lectura de las NOTAS DE CRÉDITO, para la cuenta corriente de clientes (C1; dueño, 17/12/2026). Todo filtra por la empresa: una nota de otra empresa no existe. Viven aparte de
 * `LecturasDeComprobantes` (que ya es grande) y no deciden nada: qué se aplica y cuánto lo decide quien las usa.
 */
export interface LecturasDeNotasDeCredito {
  /** La nota de crédito con ese id (`null`: no existe en la empresa, o el comprobante no es una nota de crédito). */
  deLaNota(empresa: EmpresaId, id: string): Promise<NotaDeCreditoParaAplicar | null>;
  /** Las notas de crédito AUTORIZADAS de esa factura, de la más vieja a la más nueva (vacío: no tiene). */
  autorizadasDeLaFactura(
    empresa: EmpresaId,
    facturaId: string,
  ): Promise<readonly Readonly<{ id: string; total: Importe }>[]>;
  /**
   * Las notas de crédito AUTORIZADAS creadas desde `desde`, de la más vieja a la más nueva, hasta `limite`, y SIGUIENDO a `despuesDe` (paginación por cursor: `cursor` de la última nota de la página anterior; `null` = desde el
   * principio). El cursor es el `(creado_en, id)` exacto de la base, como texto: no pierde microsegundos. Sin él, las páginas viejas taparían a las nuevas.
   */
  autorizadasDesde(
    empresa: EmpresaId,
    desde: Date,
    limite: number,
    despuesDe: string | null,
  ): Promise<readonly NotaAutorizada[]>;
}

const TIPOS_DE_NOTA_DE_CREDITO = ["NOTA_CREDITO_A", "NOTA_CREDITO_B", "NOTA_CREDITO_C"] as const;

export function crearLecturasDeNotasDeCredito(db: Kysely<FiscalDb>): LecturasDeNotasDeCredito {
  return {
    async deLaNota(empresa, id) {
      if (!esUuid(id)) return null;
      const f = await db
        .selectFrom("comprobante")
        .select([
          "id",
          "tipo_comprobante",
          "estado",
          "moneda",
          "total",
          "comprobante_asociado_id",
          "creado_por",
        ])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      if (f === undefined) return null;
      if (claseDeComprobante(tipoDeComprobanteDeLaBase(f.tipo_comprobante)) !== "NOTA_CREDITO")
        return null;
      return {
        id: comprobanteId(f.id),
        estado: deLaLista(ESTADOS_DE_COMPROBANTE_ARCA, f.estado, "estado de comprobante"),
        total: importeDesdeTexto(moneda(f.moneda), f.total),
        asociadoId:
          f.comprobante_asociado_id === null ? null : comprobanteId(f.comprobante_asociado_id),
        emitidaPor: personaId(f.creado_por),
      };
    },

    async autorizadasDeLaFactura(empresa, facturaId) {
      if (!esUuid(facturaId)) return [];
      const filas = await db
        .selectFrom("comprobante")
        .select(["id", "moneda", "total"])
        .where("empresa_id", "=", empresa)
        .where("comprobante_asociado_id", "=", facturaId)
        .where("estado", "=", "AUTORIZADO")
        .where("tipo_comprobante", "in", [...TIPOS_DE_NOTA_DE_CREDITO])
        .orderBy("creado_en")
        .orderBy("id")
        .execute();
      return filas.map((f) => ({ id: f.id, total: importeDesdeTexto(moneda(f.moneda), f.total) }));
    },

    async autorizadasDesde(empresa, desde, limite, despuesDe) {
      let consulta = db
        .selectFrom("comprobante")
        .select(["id", sql<string>`(creado_en::text || '|' || id::text)`.as("cursor")])
        .where("empresa_id", "=", empresa)
        .where("estado", "=", "AUTORIZADO")
        .where("tipo_comprobante", "in", [...TIPOS_DE_NOTA_DE_CREDITO])
        .where("creado_en", ">=", desde);
      if (despuesDe !== null) {
        const [creadoEn, id] = despuesDe.split("|");
        if (creadoEn === undefined || id === undefined || !esUuid(id)) return [];
        consulta = consulta.where(
          sql<boolean>`(creado_en, id) > (${creadoEn}::timestamptz, ${id}::uuid)`,
        );
      }
      const filas = await consulta.orderBy("creado_en").orderBy("id").limit(limite).execute();
      return filas.map((f) => ({ id: f.id, cursor: f.cursor }));
    },
  };
}
