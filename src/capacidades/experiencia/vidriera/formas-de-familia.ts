/**
 * Cómo se muestra una familia en la carta pública (dueño, 10/12/2026, «Si selector»): «Descripción» (el precio una vez y los productos debajo como texto), «Tabla» (tipos por medidas) o «En fila» (cada
 * producto con su precio). La lista vive UNA vez, acá (la usan el caso de uso que la guarda, la lectura pública y el dibujo); el CHECK de la base (`familia_forma_en_la_vidriera_ck`, 0163) la repite y una
 * prueba compara las dos. Sin forma elegida (`null`) rige la regla automática de la carta (`formaDeLaFamilia`).
 */
export const FORMAS_DE_LA_FAMILIA_EN_LA_CARTA = ["DESCRIPCION", "TABLA", "EN_FILA"] as const;
export type FormaDeLaFamiliaEnLaCarta = (typeof FORMAS_DE_LA_FAMILIA_EN_LA_CARTA)[number];

/** ¿Es una de las formas que existen? (lo que llega de afuera o de la base no es un tipo hasta pasar por acá). */
export const esFormaDeLaFamiliaEnLaCarta = (valor: unknown): valor is FormaDeLaFamiliaEnLaCarta =>
  typeof valor === "string" &&
  (FORMAS_DE_LA_FAMILIA_EN_LA_CARTA as readonly string[]).includes(valor);
