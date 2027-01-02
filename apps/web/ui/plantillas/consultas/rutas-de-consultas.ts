/** Las direcciones de «Consultas» de alojamiento: una regla, un lugar (páginas, menú, servidor y recorrido). */
export const RUTA_DE_CONSULTAS = "/reservas/consultas";
export const RUTA_DE_NUEVA_CONSULTA = "/reservas/consultas/nueva";
export const RUTA_DE_LA_CONSULTA = "/reservas/consultas/consulta";

export const rutaDeLaConsulta = (consultaId: string): string =>
  `${RUTA_DE_LA_CONSULTA}?id=${encodeURIComponent(consultaId)}`;
