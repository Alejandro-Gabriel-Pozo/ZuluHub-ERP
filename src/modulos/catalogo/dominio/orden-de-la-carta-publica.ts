import type { ProductoPublicado } from "../../../puertos/vidriera-publica";
import type { CartaLeida, SeccionLeida } from "./carta-publicada";
import { renglonesDeSeccion, renglonesEnSuOrden } from "./renglones-de-seccion";

/**
 * El orden de los productos de UNA sección en la carta que ve el comensal (DEC-CAT-048): en una sección «Alfabético» (la de siempre, y la de todas hasta que alguien toque ↑/↓) salen tal como llegaron
 * (sin cambio alguno); en una «A mano», en el orden de sus renglones guardado por `ordenarRenglonesDeSeccion` (la MISMA regla que ve quien la administra, `renglonesEnSuOrden`). Una familia agrupada
 * ocupa su lugar con sus productos juntos, en el orden de la familia (el Libro la dibuja en el lugar del primero); lo que no es de ningún renglón (no debería pasar) va al final, como llegó. Pura.
 */
export function enElOrdenDeLaSeccion(
  leida: Pick<CartaLeida, "productos" | "familias">,
  seccion: SeccionLeida,
  publicados: readonly ProductoPublicado[],
): readonly ProductoPublicado[] {
  if (seccion.ordenDeRenglones !== "A_MANO") return publicados;
  const familias = leida.familias ?? [];
  const lugares = new Map<string, number | null>([
    ...leida.productos.map((p) => [`PRODUCTO:${p.id}`, p.lugarEnLaCarta ?? null] as const),
    ...familias.map((f) => [`FAMILIA:${f.id}`, f.orden ?? null] as const),
  ]);
  const renglones = renglonesEnSuOrden(
    "A_MANO",
    renglonesDeSeccion(seccion.id, leida.productos, familias),
    (r) => lugares.get(`${r.tipo}:${r.id}`) ?? null,
  );
  const porId = new Map(publicados.map((p) => [p.id, p] as const));
  const ordenados = renglones.flatMap((r) =>
    (r.tipo === "PRODUCTO"
      ? [r.id]
      : (familias.find((f) => f.id === r.id)?.miembros.map((m) => m.productoId) ?? [])
    ).flatMap((id) => porId.get(id) ?? []),
  );
  const puestos = new Set(ordenados.map((p) => p.id));
  return [...ordenados, ...publicados.filter((p) => !puestos.has(p.id))];
}
