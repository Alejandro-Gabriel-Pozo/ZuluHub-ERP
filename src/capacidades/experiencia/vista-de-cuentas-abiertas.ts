import type { LineaDelFolio } from "./vista-del-folio";

/** Lo que entrega «Cuentas abiertas» a la pantalla, ya recortado por el servidor. Solo tipos: la pantalla no importa la composición. */
export type CuentaAbierta = Readonly<{
  estadiaId: string;
  /** `null` en una estadía cargada sin reserva: igual figura. */
  reservaId: string | null;
  habitacion: string;
  titular: string;
  entrada: string;
  salida: string;
  motivos: readonly LineaDelFolio[];
}>;

export type CursorDeCuentas = Readonly<{ entrada: string; estadiaId: string }>;

/** Una página puede venir corta o vacía y traer `siguiente`: quedan estadías por mirar. */
export type CuentasAbiertas = Readonly<{
  cuentas: readonly CuentaAbierta[];
  siguiente: CursorDeCuentas | null;
}>;
