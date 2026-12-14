/**
 * Los tipos de la devolución con medio y del ingreso de dinero (PR-E1) que caja ofrece afuera: partido de `publico.ts` para que ningún archivo pase de 400 líneas.
 */
export type {
  EntradaDeDevolverDinero,
  ErrorAlDevolverDinero,
  SalidaDeDevolverDinero,
} from "../casos-de-uso/devolver-dinero";
export type {
  EntradaDeAnularDevolucion,
  ErrorAlAnularDevolucion,
  SalidaDeAnularDevolucion,
} from "../casos-de-uso/anular-devolucion";
export type {
  EntradaDeRegistrarIngresoDeDinero,
  ErrorAlRegistrarIngresoDeDinero,
  SalidaDeRegistrarIngresoDeDinero,
} from "../casos-de-uso/registrar-ingreso-de-dinero";
export type {
  EntradaDeAnularIngresoDeDinero,
  ErrorAlAnularIngresoDeDinero,
  SalidaDeAnularIngresoDeDinero,
} from "../casos-de-uso/anular-ingreso-de-dinero";
export type {
  EntradaDeDevolverIngresoDeDinero,
  ErrorAlDevolverIngresoDeDinero,
  SalidaDeDevolverIngresoDeDinero,
} from "../casos-de-uso/devolver-ingreso-de-dinero";
