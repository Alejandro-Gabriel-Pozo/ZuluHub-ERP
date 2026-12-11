/**
 * El contenido de una página armada, sin el menú: lo que está dentro de su `<main>`. El menú lateral (botón y lista de entradas) va en la cabecera, ANTES del contenido, y trae sus
 * propios `<button>` y `<li>`: una prueba que afirma «esta pantalla no tiene botones» o «una fila por producto» lo afirma sobre la pantalla, no sobre el menú. Sin `<main>` devuelve
 * el texto entero (una página sin armazón se mira completa).
 */
export function delContenido(marcado: string): string {
  const desde = marcado.indexOf("<main");
  const hasta = marcado.lastIndexOf("</main>");
  if (desde === -1 || hasta === -1 || hasta < desde) return marcado;
  return marcado.slice(desde, hasta + "</main>".length);
}
