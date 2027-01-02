/**
 * El año de una fecha de servicio tiene que ser creíble: 2000 a 2200, como el resto de las fechas de la app. Previene: «26» por «2026» en el
 * campo de fecha deja el año 0026 y sale un comprobante que no se puede corregir. Una sola regla para el servidor y la pantalla.
 */
export const anioDeServicioAdmitido = (fecha: string): boolean =>
  fecha >= "2000-01-01" && fecha <= "2200-12-31";
