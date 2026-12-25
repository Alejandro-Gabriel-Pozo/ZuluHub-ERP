import { FORMA_DE_LA_VARIACION } from "../../primitivas/dinero/variacion-de-tarifa";
import { REGLA_DE_IMPORTE } from "./importe-tipeado";
import type { ReglaDeNumero } from "./numero-argentino";

/** Lo que admite el campo «Valor» de una regla de tarifa según su tipo (DEC-RES-052). Los dos que pueden bajar el precio llevan signo; el reemplazo es un precio. Chequeo: `numero-argentino.test.ts`. */
export const REGLA_DE_PORCENTAJE_DE_TARIFA: ReglaDeNumero = {
  ...FORMA_DE_LA_VARIACION,
  conSigno: true,
};
export const REGLA_DE_MONTO_FIJO_DE_TARIFA: ReglaDeNumero = {
  ...REGLA_DE_IMPORTE,
  conSigno: true,
};
