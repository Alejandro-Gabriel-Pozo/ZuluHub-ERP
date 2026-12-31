import type { ErrorDeDevolucion } from "../modulos/compras/publico";

/** El rechazo de anular un pago que pide elegir en qué caja entra el efectivo (A-116). Aparte, para que quien anula y quien arma la elección no se importen en círculo. */
export const esDevolucionEnCaja = (error: unknown): error is ErrorDeDevolucion =>
  typeof error === "object" &&
  error !== null &&
  (error as { error?: unknown }).error === "DEVOLUCION_EN_CAJA";
