import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Los dos textos de la venta de una promoción (E8-T10, PR-E1b): ya aprobados (`catalogo.promocion.menu`, DEC-CAT-056; `catalogo.promocion.elige_uno`, DEC-CAT-061). El resto sale de los textos de la venta. */
export type TextosDeVentaDePromocion = Readonly<{ promociones: string; eligeUno: string }>;

export function textosDeVentaDePromocion(): TextosDeVentaDePromocion {
  return {
    promociones: texto({}, "catalogo.promocion.menu"),
    eligeUno: texto({}, "catalogo.promocion.elige_uno"),
  };
}
