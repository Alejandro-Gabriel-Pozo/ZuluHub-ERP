/**
 * Lo que la pantalla «Reserva» dibuja (maqueta v1 del dueño; DEC-RES-046), ya con todo resuelto: textos, estados y qué botones lleva cada habitación. Lo arma `modelo-de-la-reserva.ts` (puro, sin React)
 * y lo consumen `PantallaDeLaReserva.tsx` y `AccionesDeLaHabitacion.cliente.tsx`. Este archivo no importa el vocabulario: el navegador lo carga entero. Las pruebas están en
 * `test/web/modelo-de-la-reserva.test.ts`.
 */

export type EstadoDeLaTarjeta = "confirmada" | "en_casa" | "finalizada" | "cancelada" | "no_show";

/** Las cuatro acciones de recepción de una habitación. */
export type AccionDeLaHabitacion = "entrada" | "salida" | "no_show" | "cancelar";

export type BotonDeLaHabitacion = Readonly<{ accion: AccionDeLaHabitacion; texto: string }>;

export type DatoDelHuesped = Readonly<{ rotulo: string; valor: string }>;

export type TarjetaDeLaReserva = Readonly<{
  /** El id de la estadía. */
  id: string;
  /** «Habitación 101». */
  titulo: string;
  estado: EstadoDeLaTarjeta;
  /** «Confirmada», «En la casa», «Finalizada», «Cancelada» o «No se presentó». */
  textoDelEstado: string;
  /** «Estándar Doble · Doble matrimonial»; `null` si no se pudo leer ni el tipo, ni el armado, ni la cama. */
  producto: string | null;
  /** «Entrada 12/12/2026 · Salida 15/12/2026 · 3 noches · Adultos 2 · Menores 0». */
  detalle: string;
  /** «Motivo: …» en una cancelada; `null` en las demás. */
  motivo: string | null;
  /** Solo las acciones que la persona puede hacer y que el estado permite. */
  botones: readonly BotonDeLaHabitacion[];
}>;

export type TextosDeLaVentanaDeCancelar = Readonly<{
  /** «Cancelar»: abre la ventana y la confirma. */
  cancelar: string;
  volver: string;
  cerrar: string;
  motivo: string;
}>;

export type ReservaArmada = Readonly<{
  /** «Reserva N.º 17». */
  titulo: string;
  /** «Huésped» y sus datos (solo los que existen). */
  huesped: Readonly<{ titulo: string; datos: readonly DatoDelHuesped[] }>;
  /** «Habitaciones» y una tarjeta por habitación. */
  habitaciones: Readonly<{ titulo: string; tarjetas: readonly TarjetaDeLaReserva[] }>;
  ventana: TextosDeLaVentanaDeCancelar;
}>;
