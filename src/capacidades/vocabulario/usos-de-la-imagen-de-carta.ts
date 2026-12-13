import type { UsoDeTexto } from "./uso-y-fuente-de-texto";

/** Los textos de la dirección de una imagen (rótulo, «Quitar» y aviso) sirven al logo y a la portada de la carta, y a la foto de un producto (DEC-CAT-044): un solo texto, tres datos. */
export const USOS_DE_LA_IMAGEN_DE_CARTA = [
  { como: "DATO", dato: "logo-de-la-carta" },
  { como: "DATO", dato: "portada-de-la-carta" },
  { como: "DATO", dato: "foto-de-producto" },
] as const satisfies readonly UsoDeTexto[];
