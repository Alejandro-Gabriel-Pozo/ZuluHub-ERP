import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { Renglon } from "../persistencia/repositorio-de-precio";
import type { TxDeReservas } from "./contrato";

const INCLUIDOS: readonly (string | null)[] = ["INCLUIDO", "MENOR_INCLUIDO"];

/**
 * Qué producto (el concepto de alojamiento) se anota cuando quien carga no elige uno: al regalar una noche sin precio y al escribir el precio a mano desde la ficha. No cambia ningún importe: se toma el de una noche ya pactada de la estadía; si no hay, el de la última que se anuló; y si no, el concepto base de la primera
 * tarifa activa (por nombre) de su sucursal. Así no dependen de ver el catálogo ni las tarifas. `null`: no hay de dónde tomarlo.
 */
export async function productoDeLaCortesia(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  vigentes: readonly Renglon[],
): Promise<string | null> {
  const pactado = vigentes.find((r) => !INCLUIDOS.includes(r.clave));
  if (pactado !== undefined) return pactado.productoId;
  // Con todas las noches quitadas, lo que se cobraba antes: así nunca queda sin poder volver a ponerle precio por no haber tarifas.
  const anterior = await tx.renglonesPactados.productoAnulado(contexto.empresaId, estadia.id);
  if (anterior !== null) return anterior;
  const tarifas = await tx.tarifas.listarTarifas(contexto.empresaId, [estadia.sucursalId]);
  const activas = tarifas
    .filter((t) => t.estado === "ACTIVA")
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  for (const tarifa of activas) {
    const conceptos = await tx.tarifas.conceptosVigentes(contexto.empresaId, tarifa.id);
    const base = conceptos.find((c) => c.rol === "BASE");
    if (base !== undefined) return base.productoId;
  }
  return null;
}
