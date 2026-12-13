/**
 * Las direcciones de las pantallas de Reservas (PR-RES-1): una regla, un lugar. Las usan las páginas, el menú, el servidor (`revalidatePath`) y el recorrido.
 */
export const RUTA_DE_HABITACIONES = "/reservas/habitaciones";
export const RUTA_DE_TIPOS_DE_HABITACION = "/reservas/tipos-de-habitacion";
export const RUTA_DE_BLOQUEOS = "/reservas/bloqueos";
export const RUTA_DE_ARMADOS = "/reservas/armados";
export const RUTA_DE_CAMAS = "/reservas/camas";
export const RUTA_DE_CALENDARIO = "/reservas/calendario";
export const RUTA_DE_CARGAR_RESERVA = "/reservas/cargar-reserva";
export const RUTA_DE_RESERVA = "/reservas/reserva";

/** La dirección de la reserva con ese id: la usan el «Ver reserva» del Calendario y las pruebas. El id viaja como el navegador lo escribe: la página lo valida. */
export const rutaDeLaReserva = (reservaId: string): string =>
  `${RUTA_DE_RESERVA}?id=${encodeURIComponent(reservaId)}`;
