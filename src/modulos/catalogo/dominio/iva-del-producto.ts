import { porcentajeATexto } from "../../../primitivas/cantidad/porcentaje";
import { esCodigoDeAlicuota, porcentajeDeAlicuota } from "../../fiscal/publico";

/**
 * El IVA que lleva un producto, en puntos porcentuales (texto, 4 decimales: «21.0000»), a partir del código de su alícuota. Exento y no gravado no llevan IVA: «0.0000». Un código que no es de la lista
 * (la base no debería guardar otro, pero no se asume) es `null`: quien lo usa dice «sin dato» en vez de inventar una alícuota. La fuente de los códigos y de sus porcentajes es el módulo fiscal; acá solo se traduce.
 * Previene: que stock repita la lista de alícuotas o trate un código raro como cero por ciento.
 */
export function ivaEnPuntosDelProducto(codigo: string): string | null {
  if (!esCodigoDeAlicuota(codigo)) return null;
  const porcentaje = porcentajeDeAlicuota(codigo);
  return porcentaje === null ? "0.0000" : porcentajeATexto(porcentaje);
}
