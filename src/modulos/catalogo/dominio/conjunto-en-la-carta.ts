/**
 * «Sale en la carta» de una promoción (E8-T10, PR-E3; dueño, 19/12/2026): cuándo una promoción prendida SE OFRECE de verdad en la carta pública de un local. UNA sola regla, pura, que lee la
 * carta pública al armarla (nada se copia: si mañana se oculta un plato, la promoción desaparece sola, y vuelve con el plato).
 *
 * La regla (d) del dueño: «la promoción no se muestra si algún plato que lleva está oculto o agotado» (agotado = «Ocultar», DDD:91; «hoy no ofrecemos esto» también lo saca de la carta).
 *  - Un lugar FIJO lleva ese plato: tiene que estar visible en la carta del local.
 *  - Un lugar A ELEGIR se ofrece mientras quede AL MENOS UN plato elegible visible (los de su lista, o los de su sección si no tiene lista). SUPUESTO (DEC-CAT-076; Padre, 21/12/2026), pendiente del dueño:
 *    «basta uno»; si el dueño quiere «ninguno oculto en toda la sección», se cambia solo acá.
 *  - Sin lugares no hay nada que ofrecer: no se muestra (cierra ante la duda).
 */

export type LugarDelConjunto =
  | Readonly<{ tipo: "FIJO"; productoId: string }>
  | Readonly<{
      tipo: "ELECCION_EN_SECCION";
      seccionId: string;
      /** Los platos de la lista del lugar; vacía = rige toda la sección. */
      candidatos: readonly string[];
    }>;

/** Un plato que HOY sale en la carta del local (el que pasó la regla de `fueraDeLaCartaPor`) y la sección en que sale. */
export type PlatoVisibleEnLaCarta = Readonly<{ productoId: string; seccionId: string }>;

export function conjuntoSeOfreceEnLaCarta(
  lugares: readonly LugarDelConjunto[],
  visibles: readonly PlatoVisibleEnLaCarta[],
): boolean {
  if (lugares.length === 0) return false;
  const ids = new Set(visibles.map((v) => v.productoId));
  return lugares.every((lugar) => {
    if (lugar.tipo === "FIJO") return ids.has(lugar.productoId);
    return lugar.candidatos.length > 0
      ? lugar.candidatos.some((id) => ids.has(id))
      : visibles.some((v) => v.seccionId === lugar.seccionId);
  });
}
