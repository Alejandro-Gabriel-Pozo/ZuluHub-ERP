import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los dos textos de «Sale en la carta» de una promoción (E8-T10, PR-E3): el nombre del interruptor (SUPUESTO de Padre pendiente del dueño, DEC-CAT-075) y el de la sección, ya aprobado
 * («Sección de la carta»). Aparte de `textos-de-promocion.ts` porque solo los usa la pantalla de editar, no la de «Nueva promoción».
 */
export type TextosDeSaleEnLaCarta = ReturnType<typeof textosDeSaleEnLaCarta>;

export function textosDeSaleEnLaCarta() {
  return {
    saleEnLaCarta: texto({}, "catalogo.promocion.sale_en_la_carta"),
    seccionDeLaCarta: texto({}, "catalogo.dato.seccion_de_la_carta"),
  };
}
