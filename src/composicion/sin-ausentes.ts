import type { DatosDelCobro } from "../modulos/caja/publico";

/**
 * Los datos del cobro sin las claves ausentes: para el dominio `undefined` es «no vino» y no puede viajar como valor (`exactOptionalPropertyTypes`). En su propio archivo para que el puerto de Caja de
 * la cuenta corriente lo use sin depender de `cobrar-web.ts` (que arrastra toda la composición web: ciclo).
 */
export const sinAusentes = (
  datos: Readonly<Record<string, string | number | undefined>>,
): DatosDelCobro => Object.fromEntries(Object.entries(datos).filter(([, v]) => v !== undefined));
