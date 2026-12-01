/** El enlace a la página que sigue de una lista: su texto ya resuelto y adónde lleva. `null` en la última página. */
export type EnlaceDePaginaSiguiente = Readonly<{ texto: string; href: string }> | null;

/**
 * La dirección de una lista con el cursor de la página que sigue (`?despues=…`): sin cursor es la lista tal cual. El cursor es opaco (lo arma y lo valida el servidor) y se codifica para
 * viajar en la dirección. Una sola forma de armar la dirección, que repetían la lista de recepciones y la de facturas de compras.
 */
export const direccionConCursor = (base: string, despues: string | null): string =>
  despues === null ? base : `${base}?${new URLSearchParams([["despues", despues]]).toString()}`;

/** El enlace «Página siguiente» de una lista paginada por cursor: `null` si el servidor no dio cursor (es la última página). */
export const paginaSiguienteDe = (
  siguiente: string | null,
  texto: string,
  direccion: (despues: string) => string,
): EnlaceDePaginaSiguiente => (siguiente === null ? null : { texto, href: direccion(siguiente) });
