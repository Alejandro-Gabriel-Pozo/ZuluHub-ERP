import {
  listaDePreciosDelProducto,
  type ListaDePrecios,
} from "../../../capacidades/experiencia/vidriera/precios";
import { productoPublicado, type ProductoLeido } from "./carta-publicada";

/**
 * El precio de lista de UN producto en la carta de una sucursal, con la MISMA regla que la carta pública (DEC-CAT-036: base o medidas, más el menor recargo obligatorio; `productoPublicado` y
 * `listaDePreciosDelProducto`, sin repetirlas): lo usa la lista de platos de «Carta en línea» (DEC-CAT-048), también para los ocultos. `null` si no tiene precio para la carta (o un dato malo no deja
 * calcularlo): la pantalla dice «Sin precio». Aparte de `carta-publicada.ts`, que está en el tope de líneas por archivo.
 */
export function listaDePreciosParaLaCarta(
  p: Omit<ProductoLeido, "seccionId">,
): ListaDePrecios | null {
  // La sección no cuenta para el precio (`productoPublicado` no la mira); las cuentas de imagen tampoco (solo deciden la foto).
  const publicado = productoPublicado({ ...p, seccionId: "" }, []);
  if (publicado === null) return null;
  const lista = listaDePreciosDelProducto(publicado);
  return lista.ok ? lista.valor : null;
}
