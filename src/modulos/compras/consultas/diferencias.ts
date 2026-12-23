import {
  comprobantesConDiferenciasSinResolverDentro,
  listarDiferenciasDentro,
  obtenerToleranciasDentro,
  type DiferenciaDeLista,
  type EntradaDeListarDiferencias,
  type PaginaDeDiferencias,
  type ToleranciasVigentes,
  type VinculoDeLista,
} from "../casos-de-uso/lectura-diferencias";
import {
  listarDocumentosVinculablesDentro,
  type DocumentosVinculables,
  type DocumentoVinculable,
  type EntradaDeListarDocumentosVinculables,
} from "../casos-de-uso/lectura-de-documentos-vinculables";
import { type Lector, type RDeConsulta } from "./comun";

export type {
  DocumentosVinculables,
  DocumentoVinculable,
  EntradaDeListarDocumentosVinculables,
  DiferenciaDeLista,
  EntradaDeListarDiferencias,
  PaginaDeDiferencias,
  ToleranciasVigentes,
  VinculoDeLista,
};

export function armarConsultasDeDiferencias(leer: Lector) {
  return {
    /** Las diferencias de la conciliación de tres vías, de la más nueva a la más vieja, paginadas por cursor y filtradas por estado, tipo o factura (guard `diferencias_de_compra.ver`). */
    listarDiferencias(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeListarDiferencias = {},
    ): Promise<RDeConsulta<PaginaDeDiferencias>> {
      return leer(contexto, ["diferencias_de_compra.ver"], (tx) =>
        listarDiferenciasDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** El aviso al pagar: de las facturas pedidas, cuáles tienen diferencias sin resolver (guard `comprobantes_de_proveedor.pagar`, la de pagarlas; solo ids). Ver `comprobantesConDiferenciasSinResolverDentro`. */
    comprobantesConDiferenciasSinResolver(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteIds: readonly string[] }>,
    ): Promise<RDeConsulta<readonly string[]>> {
      return leer(contexto, ["comprobantes_de_proveedor.pagar"], (tx) =>
        comprobantesConDiferenciasSinResolverDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los documentos que se pueden vincular a una diferencia que espera uno (el selector de «Vincular»): lectura pura, dentro del alcance de sucursal; guard `diferencias_de_compra.resolver`. */
    listarDocumentosVinculables(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeListarDocumentosVinculables,
    ): Promise<RDeConsulta<DocumentosVinculables>> {
      return leer(contexto, ["diferencias_de_compra.resolver"], (tx) =>
        listarDocumentosVinculablesDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Las tolerancias vigentes de la empresa y su versión (guard `diferencias_de_compra.ver`). */
    obtenerTolerancias(contexto: Parameters<Lector>[0]): Promise<RDeConsulta<ToleranciasVigentes>> {
      return leer(contexto, ["diferencias_de_compra.ver"], (tx) =>
        obtenerToleranciasDentro(tx, contexto),
      );
    },
  };
}
