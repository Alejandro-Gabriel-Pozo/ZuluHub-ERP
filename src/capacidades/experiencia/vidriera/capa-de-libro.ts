/**
 * Qué página muestra cada posición de la pista horizontal del Libro y cómo se mueve entre páginas. Todo es puro: el componente solo le pasa lo que mide.
 * El Libro no tiene reservas automáticas por tiempo, red, ahorro de datos ni movimiento reducido (dueño, 03/12/2026, DEC-CAT-027): si la carta es Libro, se monta Libro.
 */

/** Las páginas del Libro, en orden: portada, índice y una por sección. */
export const PAGINA_PORTADA = 0;
export const PAGINA_INDICE = 1;
const PAGINAS_ANTES_DE_LAS_SECCIONES = 2;

/** La página de la sección `i` (empezando en 0). */
export function paginaDeLaSeccion(i: number): number {
  return PAGINAS_ANTES_DE_LAS_SECCIONES + i;
}

/** La página que muestra un desplazamiento horizontal: la más cercana, acotada a las que existen. */
export function paginaVisible(
  desplazamiento: number,
  anchoDePagina: number,
  paginas: number,
): number {
  if (paginas <= 0 || !(anchoDePagina > 0) || !Number.isFinite(desplazamiento))
    return PAGINA_PORTADA;
  return Math.min(paginas - 1, Math.max(0, Math.round(desplazamiento / anchoDePagina)));
}

/** El número de sección (desde 1) que se muestra en el contador, o `null` en la portada y el índice. */
export function numeroDeSeccion(pagina: number): number | null {
  return pagina < PAGINAS_ANTES_DE_LAS_SECCIONES
    ? null
    : pagina - PAGINAS_ANTES_DE_LAS_SECCIONES + 1;
}

/** El ancla sin «#» y sin codificar, o `null` si viene mal codificada. */
function anclaLegible(ancla: string): string | null {
  const sinNumeral = ancla.startsWith("#") ? ancla.slice(1) : ancla;
  try {
    return decodeURIComponent(sinNumeral);
  } catch {
    return null;
  }
}

/** La página a la que lleva `#<slug>`: la de esa sección, o `null` si ninguna sección tiene ese ancla. */
export function paginaDelAncla(ancla: string, idsDeSecciones: readonly string[]): number | null {
  const id = anclaLegible(ancla);
  if (id === null) return null;
  const i = idsDeSecciones.indexOf(id);
  return i === -1 ? null : paginaDeLaSeccion(i);
}

/** La página vecina (`+1` siguiente, `-1` anterior), sin salirse de la primera ni de la última. */
export function paginaVecina(actual: number, paso: 1 | -1, paginas: number): number {
  return Math.min(paginas - 1, Math.max(0, actual + paso));
}

/** Cuánto contenido (en px) tiene que sobrar para que la hoja cuente como «con más por recorrer»: por debajo, es redondeo del navegador. */
export const PX_DE_TOLERANCIA_DEL_INDICADOR = 8;

/** El mínimo del pulgar del riel, en porcentaje del riel: una hoja muy larga no lo deja del tamaño de un punto. */
export const PORCENTAJE_MINIMO_DEL_PULGAR = 8;

export type IndicadorDeHoja = Readonly<{
  /** La hoja se desplaza hacia abajo: el riel lateral se ve. */
  hayRiel: boolean;
  /** Todavía queda contenido debajo: el degradé del pie se ve. */
  hayMasAbajo: boolean;
  /** Dónde empieza el pulgar y cuánto mide, en porcentaje del riel. */
  pulgarInicio: number;
  pulgarAlto: number;
}>;

const SIN_INDICADOR: IndicadorDeHoja = {
  hayRiel: false,
  hayMasAbajo: false,
  pulgarInicio: 0,
  pulgarAlto: 100,
};

/**
 * El indicador de «hay más» de una hoja (maqueta v4 del Libro, dueño 01/12/2026): degradé al pie y riel fino con un pulgar proporcional, visibles solo mientras hay contenido por recorrer.
 * Pura: el componente le pasa lo que mide (`scrollHeight`, `clientHeight`, `scrollTop`). Una medida que no se pudo leer (NaN, negativa) cuenta como «no hay nada que mostrar»: ante la duda, sin indicador.
 */
export function indicadorDeHoja(medidas: {
  alturaTotal: number;
  alturaVisible: number;
  desplazamiento: number;
}): IndicadorDeHoja {
  const { alturaTotal, alturaVisible, desplazamiento } = medidas;
  if (![alturaTotal, alturaVisible, desplazamiento].every((n) => Number.isFinite(n) && n >= 0)) {
    return SIN_INDICADOR;
  }
  if (alturaVisible === 0) return SIN_INDICADOR;
  const recorrible = alturaTotal - alturaVisible;
  if (recorrible <= PX_DE_TOLERANCIA_DEL_INDICADOR) return SIN_INDICADOR;
  const pulgarAlto = Math.max(PORCENTAJE_MINIMO_DEL_PULGAR, (alturaVisible / alturaTotal) * 100);
  const avance = Math.min(1, desplazamiento / recorrible);
  return {
    hayRiel: true,
    hayMasAbajo: recorrible - desplazamiento > PX_DE_TOLERANCIA_DEL_INDICADOR,
    pulgarInicio: (100 - pulgarAlto) * avance,
    pulgarAlto,
  };
}
