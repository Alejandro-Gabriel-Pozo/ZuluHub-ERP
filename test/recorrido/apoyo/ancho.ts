import type { Page } from "playwright";

/**
 * Cuánto se corre la página de costado, en px (0 = entra). Se compara contra `clientWidth`, el ancho de la pantalla:
 * en un teléfono (`isMobile`) `window.innerWidth` se agranda junto con el contenido y la comparación no atrapa nada.
 */
export const DESBORDE_HORIZONTAL =
  "document.documentElement.scrollWidth - document.documentElement.clientWidth";

export const desbordeHorizontal = (pagina: Page): Promise<number> =>
  pagina.evaluate<number>(DESBORDE_HORIZONTAL);
