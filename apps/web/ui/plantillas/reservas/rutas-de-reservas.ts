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
export const RUTA_DE_TARIFAS = "/reservas/tarifas";
export const RUTA_DE_GRUPOS = "/reservas/tarifas/grupos";
export const RUTA_DE_LA_TARIFA = "/reservas/tarifas/tarifa";
export const RUTA_DE_CORTESIAS = "/reservas/cortesias";
export const RUTA_DE_LA_POLITICA_DE_CANCELACION = "/reservas/politica-de-cancelacion";
export const RUTA_DE_SIN_PRECIO = "/reservas/sin-precio";
export const RUTA_DE_LA_CUENTA = "/reservas/cuenta";
export const RUTA_DE_CUENTAS_ABIERTAS = "/reservas/cuentas-abiertas";

/** La cuenta de una estadía; `reservaId` es a dónde vuelve. La página valida los dos. */
export const rutaDeLaCuenta = (estadiaId: string, reservaId: string): string =>
  `${RUTA_DE_LA_CUENTA}?estadia=${encodeURIComponent(estadiaId)}&reserva=${encodeURIComponent(reservaId)}`;

const RUTA_DEL_COBRO = "/reservas/cobro";

/** «Registrar cobro» de una estadía; `reservaId` es a dónde se vuelve. La página valida los dos. */
export const rutaDelCobro = (estadiaId: string, reservaId: string): string =>
  `${RUTA_DEL_COBRO}?estadia=${encodeURIComponent(estadiaId)}&reserva=${encodeURIComponent(reservaId)}`;
/** La venta rápida con la habitación ya elegida; `reservaId` es a dónde se vuelve. Solo viajan ids: la página los valida. */
export const rutaDeCargarALaHabitacion = (estadiaId: string, reservaId: string): string =>
  `/ventas/venta-rapida?estadia=${encodeURIComponent(estadiaId)}&reserva=${encodeURIComponent(reservaId)}`;

/** Facturar la estadía desde su cuenta; lleva lo mismo que la cuenta para poder volver a ella. */
export const rutaDeFacturarLaEstadia = (estadiaId: string, reservaId: string): string =>
  `${RUTA_DE_LA_CUENTA}/facturar?estadia=${encodeURIComponent(estadiaId)}&reserva=${encodeURIComponent(reservaId)}`;

/** La dirección de la tarifa con ese id. La página lo valida. */
export const rutaDeLaTarifa = (tarifaId: string): string =>
  `${RUTA_DE_LA_TARIFA}?id=${encodeURIComponent(tarifaId)}`;

/** La dirección de la reserva con ese id: la usan el «Ver reserva» del Calendario y las pruebas. El id viaja como el navegador lo escribe: la página lo valida. */
export const rutaDeLaReserva = (reservaId: string): string =>
  `${RUTA_DE_RESERVA}?id=${encodeURIComponent(reservaId)}`;

/** A donde vuelve Clientes después de crear el cliente del huésped (DEC-RES-048): la página que lo vincula con la reserva y lleva a la ficha. */
export const RUTA_DE_VINCULAR_CLIENTE = "/reservas/vincular-cliente";

/** La ruta de vuelta que Reservas manda a Clientes (`volver`): Clientes le suma `&parteId=<id>`. */
export const rutaParaVolverDeClientes = (reservaId: string): string =>
  `${RUTA_DE_VINCULAR_CLIENTE}?reservaId=${encodeURIComponent(reservaId)}`;
