/**
 * Cuándo el navegador monta la capa Libro sobre la Lista (03 §4.4, dueño 13/10/2026) y qué página muestra cada
 * posición de la pista horizontal. Todo es puro: el componente solo le pasa lo que mide.
 */

/**
 * Si la Lista ya estuvo a la vista más que esto cuando llega el script, la carta se queda en Lista: transformar la página mientras se lee es peor que no hacerlo.
 * Se cuenta desde la PRIMERA PINTURA, no desde el inicio de la navegación (dueño, 02/12/2026): el arranque en frío del servidor o una descarga lenta no son tiempo de lectura,
 * y contarlos dejaba en Lista a una PC normal según el día (medido: 1,7 s o 4,8 s en el mismo equipo).
 */
export const MS_MAXIMOS_PARA_MONTAR_EL_LIBRO = 2500;

/** Tipos de red (`navigator.connection.effectiveType`) con los que la carta no se transforma. */
const REDES_LENTAS: ReadonlySet<string> = new Set(["slow-2g", "2g"]);

export type EntornoDelLibro = Readonly<{
  /** Milisegundos que la Lista ya estaba a la vista cuando corrió el script del Libro (`msConLaListaALaVista`). */
  msConLaListaALaVista: number;
  /** `navigator.connection.saveData`, o `false` si el navegador no lo informa. */
  ahorroDeDatos: boolean;
  /** `navigator.connection.effectiveType`, o `null` si el navegador no lo informa. */
  tipoDeRed: string | null;
  /** `prefers-reduced-motion: reduce`. */
  movimientoReducido: boolean;
}>;

/**
 * Cuánto hace que la Lista está a la vista: `ahora` menos el instante de la primera pintura (ambos en ms desde el inicio de la navegación).
 * Si todavía no hay primera pintura registrada hay dos casos (dueño, 03/12/2026, «asegurame el libro»; supuesto de Padre, DEC-CAT-026):
 * - el navegador SABE medir la pintura (`navegadorMidePintura`): la hidratación llegó antes de que se registrara, o sea que la Lista todavía no estuvo a la vista, y se cuenta 0 (se monta el Libro);
 * - el navegador NO sabe medirla: se cuenta desde el inicio de la navegación, como antes (ante la duda, Lista: red de seguridad para navegadores viejos).
 * Un reloj que no se pudo leer (no finito) no se arregla: queda así y la carta se queda en Lista.
 */
export function msConLaListaALaVista(
  ahora: number,
  primeraPintura: number | null,
  navegadorMidePintura: boolean,
): number {
  if (!Number.isFinite(ahora)) return ahora;
  if (primeraPintura !== null && Number.isFinite(primeraPintura) && primeraPintura >= 0)
    return Math.max(0, ahora - primeraPintura);
  return navegadorMidePintura ? 0 : ahora;
}

/** Todo lo que no se pudo medir cuenta como «no se puede»: ante la duda la carta queda en Lista (fail closed). */
export function puedeMontarseElLibro(entorno: EntornoDelLibro): boolean {
  if (!Number.isFinite(entorno.msConLaListaALaVista)) return false;
  if (entorno.msConLaListaALaVista > MS_MAXIMOS_PARA_MONTAR_EL_LIBRO) return false;
  if (entorno.ahorroDeDatos || entorno.movimientoReducido) return false;
  return entorno.tipoDeRed === null || !REDES_LENTAS.has(entorno.tipoDeRed);
}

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
