import { RUTA_DE_COBRAR_DEUDA } from "../plantillas/cuenta-corriente/rutas-de-cuenta-corriente";

/**
 * «Cobrar deuda» (DEC-CCL-030): la puerta del mostrador para cobrar lo que un cliente debe. Pide la acción de cobrar a cuenta (la tiene el operador), no la de ver la cuenta; nace cerrada con el
 * módulo. Va en su archivo porque la tabla de Ventas está en el tope de largo; `menu.ts` la compone y la comprueba como a las demás.
 */
export const FILA_DE_COBRAR_DEUDA = {
  tipo: "pantalla",
  clave: "cobrar-deuda",
  area: "ventas",
  grupo: "caja",
  modulo: "cuenta_corriente",
  accion: "cuenta_corriente.cobrar_a_cuenta",
  perilla: null,
  href: RUTA_DE_COBRAR_DEUDA,
  etiqueta: "cuenta_corriente.cobrar_deuda.titulo",
  departamento: null,
} as const;
