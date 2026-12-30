import { fechaDeNegocio } from "../../primitivas/tiempo/fecha-de-negocio";

/**
 * ¿Lo cargó esta persona en el día de hoy? Con el sello de la sesión, la misma fórmula de la fecha. Es la excepción al permiso de devolver para anular un ingreso en efectivo propio (dueño, DEC-CAJ-160).
 * Ante una fecha que no se puede calcular, `false` (denegar por defecto).
 */
export function esPropioDeHoy(
  cargado: Readonly<{ por: string; en: Date }>,
  persona: string | null,
  ahora: Date,
  sello: Readonly<{ zonaHoraria: string; horaDeCorte: string }>,
): boolean {
  if (persona === null || cargado.por !== persona) return false;
  const hoy = fechaDeNegocio(ahora, sello.zonaHoraria, sello.horaDeCorte);
  const dia = fechaDeNegocio(cargado.en, sello.zonaHoraria, sello.horaDeCorte);
  return hoy.ok && dia.ok && hoy.valor === dia.valor;
}
