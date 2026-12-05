/**
 * Las percepciones de una factura o de un gasto como las escribe la persona (PERCEP-1, dueño 05/12/2026, DEC-COM-090): UN campo de importe por tipo, en blanco; cuando una factura trae varias del mismo tipo (por ejemplo, dos
 * jurisdicciones de Ingresos Brutos) la persona escribe la suma en el campo de su tipo. «Otro tributo» lleva además su descripción. La lista y el orden de los tipos son los del servidor (`TIPOS_DE_TRIBUTO_QUE_SE_CARGAN`): una prueba
 * (`test/web/modelo-de-percepciones.test.ts`) falla si difieren. La pantalla no suma ni valida importes: el servidor decide.
 */

export const TIPOS_DE_PERCEPCION = [
  "PERCEPCION_IVA",
  "PERCEPCION_OTROS_NACIONALES",
  "PERCEPCION_INGRESOS_BRUTOS",
  "PERCEPCION_MUNICIPAL",
  "IMPUESTO_INTERNO",
  "OTRO_TRIBUTO",
] as const;

export type TipoDePercepcion = (typeof TIPOS_DE_PERCEPCION)[number];

/** Hasta cuántos caracteres lleva la descripción de «otro tributo» (la misma regla del servidor, `LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_TRIBUTO`; lo comprueba la misma prueba). */
export const LARGO_DE_LA_DESCRIPCION_DEL_TRIBUTO = 80;

export type PercepcionesEscritas = Readonly<{
  /** El importe de cada tipo como texto decimal canónico; lo que no está o está vacío es «no hay». */
  importes: Readonly<Partial<Record<TipoDePercepcion, string>>>;
  /** La descripción de «otro tributo». */
  descripcion: string;
}>;

export const PERCEPCIONES_VACIAS: PercepcionesEscritas = { importes: {}, descripcion: "" };

export type PercepcionParaElServidor = Readonly<{
  tipo: TipoDePercepcion;
  importe: string;
  descripcion?: string;
}>;

/** Un importe escrito «cuenta» si trae algún dígito distinto de cero: vacío, `0` y `0,00` son «no hay». */
const hayImporte = (importe: string | undefined): importe is string =>
  importe !== undefined && /[1-9]/.test(importe);

export const conElImporte = (
  percepciones: PercepcionesEscritas,
  tipo: TipoDePercepcion,
  importe: string,
): PercepcionesEscritas => ({
  ...percepciones,
  importes: { ...percepciones.importes, [tipo]: importe },
});

export const conLaDescripcion = (
  percepciones: PercepcionesEscritas,
  descripcion: string,
): PercepcionesEscritas => ({
  ...percepciones,
  descripcion: descripcion.slice(0, LARGO_DE_LA_DESCRIPCION_DEL_TRIBUTO),
});

/** «Otro tributo» con importe y sin descripción: falta un dato; el campo de la descripción queda marcado y el envío, apagado. */
export const faltaLaDescripcion = (percepciones: PercepcionesEscritas): boolean =>
  hayImporte(percepciones.importes["OTRO_TRIBUTO"]) && percepciones.descripcion.trim() === "";

/**
 * La lista que viaja al servidor (en el orden fijo de los tipos): solo los tipos con importe, y la descripción solo en «otro tributo». Una fila de «otro tributo» sin descripción no sale (el envío está apagado y la cotización
 * sigue sin ella): nunca se manda un pedido que el servidor va a rechazar por una regla que la pantalla ya conoce.
 */
export function percepcionesParaElServidor(
  percepciones: PercepcionesEscritas,
): readonly PercepcionParaElServidor[] {
  return TIPOS_DE_PERCEPCION.flatMap((tipo): PercepcionParaElServidor[] => {
    const importe = percepciones.importes[tipo];
    if (!hayImporte(importe)) return [];
    if (tipo !== "OTRO_TRIBUTO") return [{ tipo, importe }];
    const descripcion = percepciones.descripcion.trim();
    return descripcion === "" ? [] : [{ tipo, importe, descripcion }];
  });
}
