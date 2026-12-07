import type { ContextoOperativo } from "../../../contexto/contexto";

/**
 * Qué productos de una compra ENTRAN al stock (E1-01): la misma pregunta que hace «Comprar y recibir» al guardar (`articulosDeVenta.controla`: artículo controlado y activo, con el módulo de stock
 * operando), hecha antes de guardar para que «Nueva compra» diga «Entra a tu stock» solo cuando de verdad entra. La composición lo arma con el puerto de stock; sin él nada entra (cierra, no supone).
 */
export interface ControlDeStockParaComprar {
  controla(
    tx: object,
    contexto: ContextoOperativo,
    productoIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
}
