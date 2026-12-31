import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de negocio de la configuración de caja (ADR-016): lo ÚNICO que sale hacia la pantalla cuando un caso de uso de medios de
 * pago no puede completarse por una regla del negocio. Cada uno tiene su texto en el catálogo (`caja.error.*`, fuente en `catalogo-caja.ts`). Cómo
 * se llega de un error del módulo a uno de estos lo decide `src/composicion/errores-de-caja.ts` (tabla exhaustiva por tipo).
 *
 * Previene: que un error de caja sin traducir se muestre crudo o se vuelva un genérico que esconde qué corregir. Chequeo: `respuesta.test.ts`
 * (todo código tiene su texto) y `errores-de-caja.test.ts` (todo error del módulo se traduce).
 */
export const CLAVES_DE_ERRORES_DE_CAJA = {
  CAJA_MEDIO_REPETIDO: "caja.error.medio_repetido",
  CAJA_CUENTA_REPETIDA: "caja.error.cuenta_repetida",
  CAJA_CAJA_REPETIDA: "caja.error.caja_repetida",
  CAJA_IDENTIFICADOR_INVALIDO: "caja.error.identificador_invalido",
  CAJA_ACCION_NO_PERMITIDA: "caja.error.accion_no_permitida",
  // Motivo que la persona puede corregir (DEC-PAN-122).
  CAJA_SERVICIO_ABIERTO: "caja.error.servicio_abierto",
  // DEC-CAJ-170: cerrar con diferencia pide decir por qué.
  CAJA_FALTA_EXPLICAR_LA_DIFERENCIA: "caja.error.falta_explicar_la_diferencia",
  // Conteo ciego (DEC-AUD-015): cerrar exige confirmar lo contado, y lo confirmado tiene que ser lo que se cierra.
  CAJA_FALTA_CONFIRMAR_EL_CONTEO: "caja.error.sin_conteo_declarado",
  CAJA_CONTEO_CAMBIO: "caja.error.conteo_cambio",
  CAJA_SIN_EFECTIVO_SUFICIENTE: "caja.error.sin_efectivo_suficiente",
  // C10 (dueño, 29/12): la caja quedaría bajo cero; la pantalla ofrece «Registrar igual».
  CAJA_EFECTIVO_NEGATIVO_AVISA: "caja.error.efectivo_negativo_avisa",
  CAJA_EFECTIVO_NEGATIVO_A_CIEGAS: "caja.error.efectivo_negativo_a_ciegas",
  // DEC-CAJ-147: el movimiento es de un pago o reintegro de proveedor vigente.
  CAJA_SE_ANULA_EN_COMPRAS: "caja.error.se_anula_en_compras",
  CAJA_FUERTE_SIN_SALDO_SUFICIENTE: "caja.fuerte.error.sin_saldo",
  CAJA_FUERTE_SALDO_CAMBIO: "caja.fuerte.error.saldo_cambio",
  // C2 (DEC-VEN-112): devolver dinero de un ticket facturado exige la nota de crédito.
  CAJA_DEVOLUCION_REQUIERE_NOTA_DE_CREDITO: "caja.error.devolucion_requiere_nota_de_credito",
  // Dueño, 28/12/2026: al llegar al tope del ticket dice cuánto se puede devolver y por qué.
  CAJA_DEVOLUCION_SUPERA_EL_TOPE: "caja.error.devolucion_supera_el_tope",
  CAJA_DEVOLUCION_SUPERA_LO_COBRADO: "caja.error.devolucion_supera_lo_cobrado",
  // Ingreso de dinero sin decir quién pagó: la pantalla ofrece confirmarlo. Reusa el texto aprobado «Sin identificar».
  CAJA_INGRESO_SIN_IDENTIFICAR: "caja.salida.sin_identificar",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeCaja = keyof typeof CLAVES_DE_ERRORES_DE_CAJA;

/** Los marcadores que cada código exige en su texto: sin ellos sale el genérico. */
export const PARAMETROS_DE_CAJA: Readonly<Partial<Record<CodigoDeCaja, readonly string[]>>> = {
  CAJA_DEVOLUCION_SUPERA_EL_TOPE: ["importe", "cobrado", "devuelto", "afavor"],
  CAJA_EFECTIVO_NEGATIVO_AVISA: ["saldo"],
};
