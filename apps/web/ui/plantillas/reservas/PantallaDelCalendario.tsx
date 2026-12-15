import type { ReactNode } from "react";
import { CalendarioDeHabitaciones } from "./CalendarioDeHabitaciones.cliente";
import type { CalendarioArmado } from "./vista-del-calendario";
import estilos from "./Reservas.module.css";

/**
 * «Calendario» (maqueta v8 del dueño, DEC-RES-041): el calendario de habitaciones de la sucursal de trabajo, por semana o por mes. Solo lee: lo que no se pudo leer (`calendario` en `null`) deja el
 * error que armó la página y nada más. El `h1` lo pone el armazón. Sin textos propios: todos llegan resueltos.
 */
export function PantallaDelCalendario({
  calendario,
  error,
}: Readonly<{ calendario: CalendarioArmado | null; error?: ReactNode }>) {
  return (
    <div className={estilos["raiz"]}>
      {error ?? null}
      {calendario === null ? null : <CalendarioDeHabitaciones calendario={calendario} />}
    </div>
  );
}
