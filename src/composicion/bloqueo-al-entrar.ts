/** Lo bloqueado de una habitación al registrar la entrada, como lo recibe la ficha de la reserva: por noches, sin `estado`; por horas o sin fin, con sus horas y el `estado` que calculó el servidor. */
export type BloqueoAlEntrarDeLaReserva = Readonly<{
  desde: string;
  hasta: string;
  motivo: string;
  horaDesde?: string | null | undefined;
  horaHasta?: string | null | undefined;
  sinFin?: boolean | undefined;
  estado?: "EN_CURSO" | "TERMINADO" | "PROGRAMADO" | undefined;
}>;
