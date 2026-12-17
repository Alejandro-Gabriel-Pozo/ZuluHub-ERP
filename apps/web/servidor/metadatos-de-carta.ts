import "server-only";

import type { Metadata } from "next";
import type { PuertaResuelta } from "../../../src/capacidades/experiencia/puerta";
import {
  metadatosDePagina,
  type MetadatosDePagina,
  type PaginaDeCarta,
} from "../../../src/capacidades/experiencia/metadatos";
import { rutaDelIconoDeLaRutaDelLogo } from "../../../src/capacidades/experiencia/vidriera/logo-publico";
import { puertaEsIndexable } from "./pedido";

/**
 * Lo que la carta le entrega al `<head>` (C3): traduce el resultado de `metadatosDePagina` al formato de Next. Es el único lugar que arma `title`,
 * `description`, Open Graph y `robots` de la carta y del producto; las páginas no escriben ninguno por su cuenta (una regla, un lugar).
 * Los metadatos para COMPARTIR (Open Graph) salen aunque la página no se indexe (maqueta `seo-y-metadatos.html`, estado «Dominio compartido»:
 * «NO aparece en buscadores, pero sí se ve bien al compartir el enlace»). Next escapa el texto al emitirlo.
 */

/** La carta que no existe, está fuera de línea o es de otra marca: los mismos bytes en todos los casos, siempre sin indexar y sin Open Graph. */
export const METADATOS_DE_CARTA_NO_DISPONIBLE: Metadata = Object.freeze({
  robots: { index: false, follow: false },
});

/**
 * El ícono de la pestaña: SOLO la ruta propia del logo que ya sirve la carta (`/<código>/logo/<versión>.webp`, la que arma la vista) RELATIVA al origen de la página (absoluta y sin puerto, sería otro origen en un host con puerto). La CSP deja `img-src 'self'`, así que nunca la
 * dirección del proveedor de imágenes; una ruta que no sea del propio sitio (no empieza con una sola `/`) no se usa. Sin logo, sin ícono.
 */
function iconosDe(logo: string | null): Pick<Metadata, "icons"> {
  const icono = rutaDelIconoDeLaRutaDelLogo(logo);
  if (icono === null || !icono.startsWith("/") || icono.startsWith("//")) return {};
  return { icons: { icon: [{ url: icono, type: "image/webp" }] } };
}

export function metadatosDeLaCarta(
  puerta: PuertaResuelta,
  pagina: PaginaDeCarta,
  ruta: string,
  /** La ruta propia del logo de esta carta o portal (`vista.identidad.logo` / `vista.logo`), o `null` si no tiene: de ahí sale la del ícono cuadrado. */
  logo: string | null = null,
): Metadata {
  // Hoy no hay de dónde sacar el logo de la marca con su ancho (la puerta pública no lo trae): sin imagen, que es lo aprobado para «no llega al tamaño».
  const m: MetadatosDePagina = metadatosDePagina({
    pagina,
    sitio: puerta.marca.nombre,
    host: puerta.host,
    ruta,
    superficieIndexable: puertaEsIndexable(puerta),
    imagen: null,
  });
  const imagenes = m.imagen === null ? [] : [{ url: m.imagen.url, width: m.imagen.ancho }];
  const descripcion = m.descripcion === null ? {} : { description: m.descripcion };
  return {
    title: m.titulo,
    ...descripcion,
    ...iconosDe(logo),
    alternates: { canonical: m.canonica },
    robots: { index: m.indexable, follow: m.indexable },
    openGraph: {
      type: "website",
      title: m.titulo,
      ...descripcion,
      url: m.canonica,
      siteName: m.nombreDelSitio,
      locale: m.idioma,
      ...(imagenes.length > 0 ? { images: imagenes } : {}),
    },
    twitter: {
      card: imagenes.length > 0 ? "summary_large_image" : "summary",
      title: m.titulo,
      ...descripcion,
      ...(imagenes.length > 0 ? { images: imagenes.map((i) => i.url) } : {}),
    },
  };
}
