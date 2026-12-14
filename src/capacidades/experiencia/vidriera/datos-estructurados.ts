import type { VistaDeProducto, VistaDeVidriera } from "./vista";

/**
 * Datos estructurados (schema.org, JSON-LD) de una carta que se indexa (DEC-CAT-050): un `Restaurant` con su `Menu`, sus secciones y sus platos con el precio. Función pura sobre la VISTA ya armada,
 * así que dice exactamente lo que la carta muestra: las mismas secciones, los mismos platos (un plato sin precio no está en la vista y tampoco acá) y el mismo precio (`importeDeLista`, que sale de la
 * misma lista de precios que `precioEnLista`, DEC-CAT-036), en texto decimal y con su moneda, nunca `number`.
 * NO lleva domicilio, teléfono, horario ni web (decisión del dueño, 12/11/2026): la lista de propiedades es cerrada y la fija la prueba. Solo se emite en una página que se indexa (lo decide la página con
 * la única regla, `esIndexable`).
 */

type Oferta =
  | Readonly<{ "@type": "Offer"; price: string; priceCurrency: string }>
  | Readonly<{ "@type": "AggregateOffer"; lowPrice: string; priceCurrency: string }>;

type Plato = Readonly<{
  "@type": "MenuItem";
  name: string;
  description?: string;
  offers: Oferta;
}>;

type SeccionDelMenu = Readonly<{
  "@type": "MenuSection";
  name: string;
  hasMenuItem: readonly Plato[];
}>;

export type DatosEstructuradosDeLaCarta = Readonly<{
  "@context": "https://schema.org";
  "@type": "Restaurant";
  name: string;
  hasMenu: Readonly<{
    "@type": "Menu";
    name: string;
    hasMenuSection: readonly SeccionDelMenu[];
  }>;
}>;

/** El precio de la lista: «$ 3.300» es una oferta con precio; «desde $ 3.300», una oferta agregada con su mínimo. */
function ofertaDe(producto: VistaDeProducto): Oferta {
  const { importe, desde } = producto.importeDeLista;
  return desde
    ? { "@type": "AggregateOffer", lowPrice: importe.monto, priceCurrency: importe.moneda }
    : { "@type": "Offer", price: importe.monto, priceCurrency: importe.moneda };
}

function platoDe(producto: VistaDeProducto): Plato {
  const descripcion = producto.descripcion?.trim() ?? "";
  return {
    "@type": "MenuItem",
    name: producto.nombre,
    ...(descripcion === "" ? {} : { description: descripcion }),
    offers: ofertaDe(producto),
  };
}

export function datosEstructuradosDeLaCarta(vista: VistaDeVidriera): DatosEstructuradosDeLaCarta {
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: vista.nombre,
    hasMenu: {
      "@type": "Menu",
      name: vista.nombre,
      hasMenuSection: vista.secciones.map((seccion) => ({
        "@type": "MenuSection",
        name: seccion.nombre,
        hasMenuItem: seccion.productos.map(platoDe),
      })),
    },
  };
}

/**
 * El JSON listo para ir dentro de un `<script type="application/ld+json">`: los nombres y descripciones los escribe el comerciante, así que `<`, `>`, `&` y los separadores de línea U+2028/U+2029
 * van escapados como secuencias `\u` de JSON. Previene: un plato llamado `</script><script>…` que cierre la etiqueta y meta código en la página.
 */
export function jsonParaEtiqueta(datos: DatosEstructuradosDeLaCarta): string {
  return JSON.stringify(datos)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
