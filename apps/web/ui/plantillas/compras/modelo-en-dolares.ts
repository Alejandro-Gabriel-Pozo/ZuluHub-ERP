/** Una factura en dólares (DEC-COM-274): lo que la persona anota además de los importes en pesos. */
export type EnDolaresEscrito = Readonly<{ totalOriginal: string; cotizacion: string }>;

export const EN_DOLARES_VACIO: EnDolaresEscrito = { totalOriginal: "", cotizacion: "" };

/** `true` si se escribió uno solo de los dos: falta el otro y no se puede enviar. */
export const faltaUnoDeLosDos = (dolares: EnDolaresEscrito): boolean =>
  (dolares.totalOriginal === "") !== (dolares.cotizacion === "");

/** Lo que sale en el pedido: los dos o nada. */
export const enDolaresParaElServidor = (
  dolares: EnDolaresEscrito,
): Readonly<{ enDolares?: EnDolaresEscrito }> =>
  dolares.totalOriginal === "" || dolares.cotizacion === "" ? {} : { enDolares: dolares };
