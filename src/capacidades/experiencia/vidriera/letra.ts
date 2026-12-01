/**
 * La perilla `letra_base` de la carta sigue en la base y en el puerto, pero la carta pública YA NO la lee: el 01/12/2026 el dueño quitó el control «Letra»
 * (reemplaza a D10 en lo que toca al control manual). Queda solo el tipo, porque el puerto `VidrieraPublicada` todavía lo trae; no se borran columnas ni datos.
 */
export const LETRAS_BASE = ["NORMAL", "GRANDE"] as const;
export type LetraBase = (typeof LETRAS_BASE)[number];
