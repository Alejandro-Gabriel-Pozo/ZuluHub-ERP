import type { ContextoOperativo } from "../../../contexto/contexto";
import { cantidadATexto, cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import type { ComposicionGuardada } from "../persistencia/modelo";
import type { TxDeConsultasDeStock } from "./contrato";
import { resolverComponentes, type FichaDeCocina, type LineaDeCocina } from "./lectura-de-recetas";

type Tx = TxDeConsultasDeStock;

/** La ficha de cocina de una versión: cantidades BRUTAS y pasos, sin costos ni precios (D99, idea 6). */
export async function fichaDeCocinaDe(
  tx: Tx,
  contexto: ContextoOperativo,
  version: ComposicionGuardada,
): Promise<FichaDeCocina> {
  const resueltos = await resolverComponentes(tx, contexto, version);
  return {
    productoId: version.productoId,
    version: version.numero,
    rinde: version.rinde,
    pasos: version.pasos,
    componentes: resueltos.map((r): LineaDeCocina => {
      return {
        productoId: r.productoId,
        nombre: r.nombre,
        tipo: r.tipo,
        cantidad: cantidadATexto(cantidadDesdeTexto(r.cantidad)),
        unidadId: r.unidadId,
      };
    }),
  };
}
