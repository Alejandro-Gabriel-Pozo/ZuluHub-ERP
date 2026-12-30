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
/** T1b (DEC-CCL-011): el ingreso de dinero en la transacción de quien llama, sin autorizar (la cobranza a cuenta del cliente: Cuenta corriente exige su acción y la de Caja antes). */
export { registrarIngresoDeDineroEnTx } from "../casos-de-uso/registrar-ingreso-de-dinero";
/** T1b (DEC-CCL-013): anular el ingreso de una cobranza a cuenta, desde Cuenta corriente y en su transacción (que espeja el libro). */
export { anularIngresoDeDineroEnTx } from "../casos-de-uso/anular-ingreso-de-dinero";
/** M2: devolver un ingreso dentro de la transacción de quien llama, sin autorizar (ver su contrato), y lo que hace falta para leer el resultado de esa transacción. */
export { devolverIngresoDeDineroEnTx } from "../casos-de-uso/devolver-ingreso-de-dinero";
export { REINTENTOS_EN_LA_SESION_DE_CAJA } from "../casos-de-uso/comun";
export {
  traducirErroresDeDevolucion,
  UNICAS_DE_LA_DEVOLUCION,
} from "../casos-de-uso/devolucion-en-tx";
