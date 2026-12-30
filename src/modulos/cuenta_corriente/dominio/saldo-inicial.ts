import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";

/**
 * El «saldo inicial» de un cliente (0277; dueño 29/12/2026, A-115): lo que ya debía cuando la empresa empezó a usar el sistema. Deja UN cargo en el libro, con origen la clave del pedido; las claves de los asientos
 * salen de la clave que manda la pantalla (un reintento repite la misma y el libro devuelve lo hecho). Puro.
 */
export const ORIGEN_DEL_SALDO_INICIAL = "cuenta_corriente.saldo_inicial";
export const CLASE_DEL_SALDO_INICIAL = "SALDO_INICIAL";
export const DETALLE_DE_LA_ANULACION_DEL_SALDO_INICIAL = "Anulación del saldo inicial";

// El espacio de nombres es fijo: cambiarlo reescribiría la identidad de lo ya asentado.
const ESPACIO = "8a1f4f0e-6c55-4c7a-9a0e-2f6d0b7c4e11";

export const claveDelCargoDelSaldoInicial = (clave: string): string =>
  uuidV5DeLista(ESPACIO, ["cargo", clave]);
export const claveDeLaAnulacionDelSaldoInicial = (clave: string): string =>
  uuidV5DeLista(ESPACIO, ["anulacion", clave]);
