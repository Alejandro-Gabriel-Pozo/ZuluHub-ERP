import type { RemitoEscrito } from "./modelo-de-nueva-compra";

/**
 * La fecha del remito propone el día de hoy (`hoy`, el de Argentina que calcula el servidor) en cuanto la persona empieza a escribir el remito (punto de venta o número). NO nace precargada: el servidor toma el
 * remito en blanco como «sin remito» y uno a medio llenar lo rechaza, así que una fecha puesta de entrada haría fallar toda compra sin remito. Si la persona borra el punto de venta y el número y la fecha era la
 * propuesta (no la escribió ella), la fecha vuelve a quedar en blanco: otra vez «sin remito». Una fecha escrita a mano nunca se toca.
 */
export function alEscribirElRemito(
  nuevo: RemitoEscrito,
  fechaSugerida: boolean,
  hoy: string,
): Readonly<{ remito: RemitoEscrito; fechaSugerida: boolean }> {
  const escribiendo = nuevo.puntoDeVenta !== "" || nuevo.numero !== "";
  if (escribiendo && nuevo.fecha === "") {
    return { remito: { ...nuevo, fecha: hoy }, fechaSugerida: true };
  }
  if (!escribiendo && fechaSugerida) {
    return { remito: { ...nuevo, fecha: "" }, fechaSugerida: false };
  }
  return { remito: nuevo, fechaSugerida };
}

/**
 * El remito a medio llenar (H10 de Usuario 0): alguno de sus tres datos escrito y otro vacío. El servidor lo rechaza («La fecha no es válida» al apretar), así que «Comprar» no se enciende hasta completarlo o dejarlo
 * en blanco («sin remito»). Solo mira que estén o no estén escritos: el formato y la validez de cada dato los decide el servidor.
 */
export const remitoAMedias = (r: RemitoEscrito): boolean => {
  const escritos = [r.puntoDeVenta, r.numero, r.fecha].filter((v) => v.trim() !== "").length;
  return escritos > 0 && escritos < 3;
};
