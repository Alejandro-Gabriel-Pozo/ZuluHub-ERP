import type { Page } from "playwright";

/**
 * Cuánto se corre la página de costado, en px (0 = entra). Se compara contra `clientWidth`, el ancho de la pantalla:
 * en un teléfono (`isMobile`) `window.innerWidth` se agranda junto con el contenido y la comparación no atrapa nada.
 *
 * Mide dos veces: tal cual y con una tipografía MÁS ANCHA (se simula separando las letras, para no depender de las
 * fuentes instaladas). El teléfono de cada persona y el CI usan fuentes distintas: lo que acá entra justo, allá no.
 * Devuelve el peor de los dos y deja la página como estaba.
 */
const SEPARACION_DE_LETRAS = "0.1em";

const DESBORDE_HORIZONTAL = `(() => {
  const raiz = document.documentElement;
  const medir = () => raiz.scrollWidth - raiz.clientWidth;
  const normal = medir();
  const antes = raiz.style.letterSpacing;
  raiz.style.letterSpacing = "${SEPARACION_DE_LETRAS}";
  const ancha = medir();
  raiz.style.letterSpacing = antes;
  return Math.max(normal, ancha);
})()`;

export const desbordeHorizontal = (pagina: Page): Promise<number> =>
  pagina.evaluate<number>(DESBORDE_HORIZONTAL);
