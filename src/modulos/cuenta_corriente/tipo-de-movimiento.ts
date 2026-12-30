import {
  CLASE_DE_LA_COBRANZA_DE_VENTA,
  CLASE_DEL_CARGO_DE_VENTA,
  ORIGEN_DE_LA_COBRANZA_DE_VENTA,
  ORIGEN_DEL_CARGO_DE_VENTA,
} from "./dominio/cargo-de-venta";
import {
  CLASE_DEL_CREDITO_A_FAVOR,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
} from "./dominio/cobranza-a-cuenta";
import { CLASE_DEL_CARGO_DE_FACTURA } from "./dominio/cargo-de-factura";
import { CLASE_DE_LA_COMPENSACION } from "./dominio/compensacion";
import { CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA } from "./dominio/nota-de-credito-de-venta";
import { CLASE_DEL_SALDO_INICIAL } from "./dominio/saldo-inicial";

/**
 * Qué es un movimiento de la cuenta del cliente, para mostrarlo (CC-5). Vive en un archivo neutro porque lo usan las consultas, que no importan el dominio (regla `consultas-sin-dominio`, ADR-005).
 * El espejo de una anulación se distingue del original por su naturaleza; una clase sin nombre aprobado es `OTRO` (nunca se inventa un nombre).
 */
export const TIPOS_DE_MOVIMIENTO = [
  "VENTA_A_CUENTA",
  "VENTA_ANULADA",
  "COBRANZA",
  "COBRANZA_ANULADA",
  "SALDO_A_FAVOR",
  "FACTURA_A_CUENTA",
  "NOTA_DE_CREDITO",
  "COMPENSACION",
  "COMPROBANTE_ANULADO",
  "SALDO_INICIAL",
  "SALDO_INICIAL_ANULADO",
  "OTRO",
] as const;
export type TipoDeMovimiento = (typeof TIPOS_DE_MOVIMIENTO)[number];

export function tipoDeMovimiento(
  clase: string,
  naturaleza: "ORIGINAL" | "ANULACION",
): TipoDeMovimiento {
  const anulado = naturaleza === "ANULACION";
  if (clase === CLASE_DEL_CARGO_DE_VENTA) return anulado ? "VENTA_ANULADA" : "VENTA_A_CUENTA";
  if (clase === CLASE_DE_LA_COBRANZA_DE_VENTA) return anulado ? "COBRANZA_ANULADA" : "COBRANZA";
  // T1b: el excedente de una cobranza a cuenta; su espejo se muestra como la anulación de una cobranza.
  if (clase === CLASE_DEL_CREDITO_A_FAVOR) return anulado ? "COBRANZA_ANULADA" : "SALDO_A_FAVOR";
  if (clase === CLASE_DEL_CARGO_DE_FACTURA) {
    return anulado ? "COMPROBANTE_ANULADO" : "FACTURA_A_CUENTA";
  }
  if (clase === CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA) {
    return anulado ? "COMPROBANTE_ANULADO" : "NOTA_DE_CREDITO";
  }
  if (clase === CLASE_DE_LA_COMPENSACION) {
    return anulado ? "COMPROBANTE_ANULADO" : "COMPENSACION";
  }
  if (clase === CLASE_DEL_SALDO_INICIAL) return anulado ? "SALDO_INICIAL_ANULADO" : "SALDO_INICIAL";
  return "OTRO";
}

export const esOrigenDeUnTicket = (origenTipo: string): boolean =>
  origenTipo === ORIGEN_DEL_CARGO_DE_VENTA;
export const esOrigenDeUnaCobranza = (origenTipo: string): boolean =>
  origenTipo === ORIGEN_DE_LA_COBRANZA_DE_VENTA;
/** T1b: el movimiento nació de un cobro a cuenta (un ingreso de dinero de Caja, sin ticket). */
export const esOrigenDeUnCobroACuenta = (origenTipo: string): boolean =>
  origenTipo === ORIGEN_DE_LA_COBRANZA_A_CUENTA;
