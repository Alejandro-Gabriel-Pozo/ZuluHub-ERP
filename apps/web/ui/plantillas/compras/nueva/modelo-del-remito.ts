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
