import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { textoDeImporte } from "../dominio/decimal";
import type { DocumentoAnulado } from "../persistencia/repositorio-de-vinculos";
import type { TxDeCompras } from "./contrato";

/**
 * Cuando se anula un documento (una nota, una factura complementaria o una devolución), la base deshace SUS vínculos y las diferencias que resolvía vuelven solas a esperar un documento, en la misma
 * transacción (DEC-COM-172). Esto deja el rastro en la auditoría, también en esa transacción: una constancia por vínculo deshecho, a nombre de quien anuló, con el estado en que quedó la
 * diferencia. Sin vínculos no escribe nada. Una regla, un lugar: lo llaman todos los caminos que anulan un comprobante de proveedor o una devolución.
 */
export async function dejarRastroDeLosVinculosDeshechos(
  tx: Pick<TxDeCompras, "vinculosDeDiferencia" | "auditoria">,
  empresaId: EmpresaId,
  persona: PersonaId,
  documento: DocumentoAnulado,
): Promise<void> {
  const deshechos = await tx.vinculosDeDiferencia.deshechosPorLaAnulacion(empresaId, documento);
  for (const { vinculo, estadoDeLaDiferencia } of deshechos) {
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "DIFERENCIA_DE_COMPRA_VINCULO_DESHECHO",
      entidad: "diferencia_de_compra",
      entidadId: vinculo.diferenciaId,
      antes: { vinculoId: vinculo.id, importeCubierto: textoDeImporte(vinculo.importeCubierto) },
      despues: { estado: estadoDeLaDiferencia, motivo: "DOCUMENTO_ANULADO", vinculoId: vinculo.id },
    });
  }
}
