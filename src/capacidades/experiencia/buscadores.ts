/**
 * `robots.txt` y `sitemap.xml` de un host (DEC-CAT-048). Funciones puras: si el host se indexa lo decide la única regla (`esIndexable` de `cabeceras.ts`) y entra como dato; qué páginas van al
 * mapa lo decide quien las lee con la puerta del host (nunca un dato del cliente). Acá solo se escribe el formato.
 *  - Host indexable: `Allow: /` y, si tiene mapa, la línea `Sitemap:` con su dirección absoluta.
 *  - Cualquier otro (host compartido, app, fuera de producción, host que no se resuelve): `Disallow: /`, todo cerrado.
 */

/** Dónde vive el mapa de un host de carta. UN lugar: lo usan `robots.txt` y la carpeta de la ruta (`apps/web/app/s/carta/sitemap.xml`, que Next fija por archivos). */
export const RUTA_DEL_MAPA_DEL_SITIO = "/sitemap.xml";

export const ROBOTS_CERRADO = "User-agent: *\nDisallow: /\n";

/** El `robots.txt` de un host. `mapa` es la dirección absoluta del `sitemap.xml`, o `null` si el host no publica uno; solo se usa si el host se indexa. */
export function textoDeRobots(indexable: boolean, mapa: string | null): string {
  if (!indexable) return ROBOTS_CERRADO;
  return `User-agent: *\nAllow: /\n${mapa === null ? "" : `Sitemap: ${mapa}\n`}`;
}

/** Los cinco caracteres reservados de XML; `&` primero, así no se escapa dos veces lo ya escapado. */
const escaparXml = (texto: string): string =>
  texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/** El `sitemap.xml` con esas direcciones (absolutas, `https`), sin repetir y en su orden. Sin fecha de cambio ni prioridad: no hay un dato fiable de cuándo cambió cada carta. */
export function xmlDelMapa(direcciones: readonly string[]): string {
  const unicas = [...new Set(direcciones)];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...unicas.map((d) => `<url><loc>${escaparXml(d)}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}
