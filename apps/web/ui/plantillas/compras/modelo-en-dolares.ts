/** Una factura en dólares (DEC-COM-274): lo que la persona anota además de los importes en pesos. */
export type EnDolaresEscrito = Readonly<{ totalOriginal: string; cotizacion: string }>;

export const EN_DOLARES_VACIO: EnDolaresEscrito = { totalOriginal: "", cotizacion: "" };

const esCero = (texto: string): boolean => /^0+(\.0*)?$/.test(texto);

/** `true` si no se puede enviar: se escribió uno solo de los dos, o alguno en cero (el servidor lo rechazaría sin decir qué campo). */
export const faltaUnoDeLosDos = (dolares: EnDolaresEscrito): boolean =>
  (dolares.totalOriginal === "") !== (dolares.cotizacion === "") ||
  esCero(dolares.totalOriginal) ||
  esCero(dolares.cotizacion);

/** Cuál de los dos campos hay que completar; ninguno si la factura no está en dólares o ya están los dos. */
export function loQueFaltaEnDolares(
  dolares: EnDolaresEscrito,
): Readonly<{ totalOriginal: boolean; cotizacion: boolean }> {
  const falta = faltaUnoDeLosDos(dolares);
  return {
    totalOriginal: falta && (dolares.totalOriginal === "" || esCero(dolares.totalOriginal)),
    cotizacion: falta && (dolares.cotizacion === "" || esCero(dolares.cotizacion)),
  };
}

/** Lo que sale en el pedido: los dos o nada. */
export const enDolaresParaElServidor = (
  dolares: EnDolaresEscrito,
): Readonly<{ enDolares?: EnDolaresEscrito }> =>
  dolares.totalOriginal === "" || dolares.cotizacion === "" ? {} : { enDolares: dolares };
