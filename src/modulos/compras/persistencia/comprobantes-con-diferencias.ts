import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { comprobanteEnElAlcance } from "./alcance-de-comprobantes";
import type { ComprasDb } from "./esquema";

export type EstadoDeDiferencia = "ABIERTA" | "ESPERANDO_DOCUMENTO" | "RESUELTA" | "ANULADA";

/** El alcance es el de la FACTURA de origen, como el resto de Compras (`comprobanteEnElAlcance`): sin sucursales no se asume «todas». */
export const facturaEnElAlcance = (sucursales: readonly string[], personaId: string | null) =>
  sql<boolean>`exists (select 1 from comprobante_de_proveedor c where c.empresa_id = diferencia_de_compra.empresa_id and c.id = diferencia_de_compra.comprobante_id and ${comprobanteEnElAlcance(sucursales, personaId)})`;

export interface LectorDeComprobantesConDiferencias {
  /** De los comprobantes pedidos, cuáles tienen alguna diferencia en alguno de `estados`, con el mismo alcance de sucursal que `listar`. Solo sus ids: ni importes ni diferencias. */
  comprobantesConDiferencias(
    empresa: EmpresaId,
    filtro: Readonly<{
      comprobanteIds: readonly string[];
      estados: readonly EstadoDeDiferencia[];
      sucursales: "TODAS" | readonly string[];
      personaId: PersonaId | null;
    }>,
  ): Promise<readonly string[]>;
}

export function crearLectorDeComprobantesConDiferencias(
  db: Kysely<ComprasDb>,
): LectorDeComprobantesConDiferencias {
  return {
    async comprobantesConDiferencias(empresa, filtro) {
      if (filtro.comprobanteIds.length === 0) return [];
      if (filtro.sucursales !== "TODAS" && filtro.sucursales.length === 0) return [];
      let consulta = db
        .selectFrom("diferencia_de_compra")
        .select("comprobante_id")
        .distinct()
        .where("empresa_id", "=", empresa)
        .where("comprobante_id", "in", filtro.comprobanteIds)
        .where("estado", "in", filtro.estados);
      if (filtro.sucursales !== "TODAS") {
        consulta = consulta.where(facturaEnElAlcance(filtro.sucursales, filtro.personaId));
      }
      return (await consulta.execute()).map((f) => f.comprobante_id);
    },
  };
}
