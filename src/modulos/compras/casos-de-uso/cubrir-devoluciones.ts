import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

/** Cuántas devoluciones puede cubrir una nota (y cuántas pendientes se ofrecen). */
export const MAXIMO_DE_DEVOLUCIONES_POR_NOTA = 50;

/** Bloquea cada devolución (la anulación toma el mismo bloqueo), la comprueba y deja el vínculo. Si una no sirve, no se carga la nota. */
export async function cubrirDevoluciones(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  pedido: Readonly<{
    devoluciones: readonly string[];
    notaId: string;
    proveedorId: string;
    persona: string;
  }>,
): Promise<Resultado<null, ErrorDeCompras>> {
  const { empresaId } = contexto;
  if (pedido.devoluciones.length === 0) return ok(null);
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  for (const id of pedido.devoluciones) {
    const devolucion = await tx.devolucionesAProveedor.bloquear(empresaId, id);
    if (
      devolucion === null ||
      devolucion.estado !== "CONFIRMADA" ||
      (alcance !== "TODAS" && !alcance.some((s) => s === devolucion.sucursalId))
    ) {
      return err("DEVOLUCION_NO_ENCONTRADA");
    }
    if (devolucion.proveedorId !== pedido.proveedorId) return err("DEVOLUCION_DE_OTRO_PROVEEDOR");
    await tx.devolucionesAProveedor.cubrirConNota(empresaId, {
      devolucionId: id,
      notaId: pedido.notaId,
      registradoPor: pedido.persona,
    });
  }
  return ok(null);
}
