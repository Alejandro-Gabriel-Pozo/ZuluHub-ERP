import type { ClaveDeTexto } from "../vocabulario/catalogo";
import { texto } from "../vocabulario/vocabulario";

/**
 * Los códigos públicos de negocio de ventas (ADR-016): lo ÚNICO que sale hacia la pantalla cuando una consulta o un caso de uso del mostrador no puede completarse por una regla del
 * negocio. Hay TRES: el genérico «Esta acción no está permitida» (aprobado por el dueño el 30/10/2026, «Interfaz sobria»: mensaje genérico antes que uno por acción; mismo texto que
 * `caja.error.accion_no_permitida`) y «Primero acreditá la factura con una nota de crédito» (anular un ticket con factura vigente; DDD:171 c, DEC-0782) y «No se puede cargar a cuenta una venta de $0.» (venta a cuenta corriente de total 0; dueño, 26/11/2026, DEC-VEN-003). Ningún otro texto específico de ventas está aprobado: no se inventa uno por error. Cómo se llega de
 * un error del módulo a este código lo decide `src/composicion/errores-de-ventas.ts` (lista de permitidos). Previene: que un error de ventas salga crudo a la pantalla o que se invente un
 * texto por cada regla del dominio. Chequeo: `respuesta-de-ventas.test.ts` (el código tiene su texto) y `errores-de-ventas.test.ts`.
 */
export const CLAVES_DE_ERRORES_DE_VENTAS = {
  VENTAS_ACCION_NO_PERMITIDA: "ventas.error.accion_no_permitida",
  VENTAS_TICKET_CON_FACTURA_VIGENTE: "ventas.error.ticket_con_factura_vigente",
  VENTAS_TICKET_CON_NOTA_PARCIAL: "ventas.error.ticket_con_nota_parcial",
  VENTAS_TICKET_EN_FACTURA_CARGADA: "ventas.error.ticket_en_factura",
  VENTAS_COBRO_EN_FACTURA_CARGADA: "ventas.error.cobro_en_factura_cargada",
  VENTAS_VENTA_A_CERO_A_CUENTA: "ventas.error.venta_a_cero_a_cuenta",
  VENTAS_CUENTA_MOSTRADA_CON_IMPORTE: "ventas.error.cuenta_mostrada_con_importe",
  // Motivos que la persona puede corregir (DEC-PAN-122).
  VENTAS_CAJA_CERRADA: "ventas.error.caja_cerrada",
  VENTAS_CAJA_EN_CIERRE: "ventas.error.caja_en_cierre",
  VENTAS_TICKET_YA_ANULADO: "ventas.error.ticket_ya_anulado",
  VENTAS_DEVOLUCION_PREVIA_POR_OTRO_MEDIO: "ventas.error.devolucion_previa_por_otro_medio",
  VENTAS_VENTA_CON_PAGOS_EN_CUENTA: "ventas.error.venta_con_pagos_en_cuenta",
  // Cargar a la habitación (DEC-RES-101 y 112). El de la salida nombra la habitación y lo escribe la hoja, que sabe cuál se eligió; en cualquier otro lugar este código cae en el genérico.
  VENTAS_HABITACION_SIN_CONSUMOS: "ventas.habitacion.sin_consumos",
  VENTAS_HABITACION_YA_SALIO: "ventas.error.habitacion_ya_salio",
  VENTAS_FECHA_DESDE_INVALIDA: "fiscal.pantalla.listado_error_fecha_desde_no_existe",
  VENTAS_FECHA_HASTA_INVALIDA: "fiscal.pantalla.listado_error_fecha_hasta_no_existe",
  VENTAS_PERIODO_INVERTIDO: "fiscal.pantalla.listado_error_fechas_invertidas",
  VENTAS_PERIODO_DEMASIADO_LARGO: "ventas.anulaciones.periodo_largo",
  VENTAS_DEMASIADAS_ANULACIONES: "ventas.anulaciones.demasiadas",
  VENTAS_DEMASIADAS_CORTESIAS: "ventas.cortesias.demasiadas",
  VENTAS_DEUDA_CAMBIO: "ventas.error.deuda_cambio",
  VENTAS_VENTA_COMPENSADA: "ventas.error.venta_compensada",
  // A-78: facturar la venta a cuenta antes de compensarla (los cuatro llevan el número del ticket) y el permiso de facturarla impaga.
  VENTAS_COMPENSAR_SIN_FACTURA: "ventas.error.compensar_sin_factura",
  VENTAS_COMPENSAR_SIN_AUTORIZAR: "ventas.error.compensar_sin_autorizar",
  VENTAS_COMPENSAR_FACTURA_RECHAZADA: "ventas.error.compensar_factura_rechazada",
  VENTAS_COMPENSAR_FACTURA_ANULADA: "ventas.error.compensar_factura_anulada",
  VENTAS_FACTURAR_SIN_COBRAR_SIN_PERMISO: "ventas.error.facturar_sin_cobrar_sin_permiso",
  // La venta dejó de poder facturarse (p. ej. se apagó «Facturar antes de cobrar» con la hoja abierta): el aviso dice cómo seguir (DEC-PAN-138).
  VENTAS_TICKET_NO_FACTURABLE: "ventas.error.ticket_no_facturable",
  VENTAS_TICKET_CON_DEVOLUCION: "ventas.error.ticket_con_devolucion",
  VENTAS_TICKET_CON_DEVOLUCION_SIN_PERMISO: "ventas.error.ticket_con_devolucion_sin_permiso",
  // «Para revisar»: la marca llegó a su tope de cambios (0274); el texto dice a quién acudir.
  VENTAS_REVISION_SIN_MAS_CAMBIOS: "para_revisar.sin_mas_cambios",
  // Pasar el límite de crédito sin haber confirmado ese exceso: el mismo aviso de la hoja, sin el genérico (A-112 p.26).
  VENTAS_SUPERA_EL_LIMITE: "cuenta_corriente.vender.supera_el_limite",
  // Quien no puede dar cortesías lee qué permiso le falta (DEC-PAN-138), con el texto ya aprobado.
  VENTAS_SIN_PERMISO_DE_CORTESIA: "error.sin_permiso_con_nombre",
} as const satisfies Record<string, ClaveDeTexto>;

/** Los permisos que un código de la tabla puede nombrar, tal como se llaman en «Roles». */
export const NOMBRES_DE_PERMISO_PUBLICOS: readonly string[] = [
  texto({}, "roles.accion.cortesias.dar"),
];

/** Los marcadores que exige el texto de cada código. */
export const PARAMETROS_DE_VENTAS = {
  VENTAS_SIN_PERMISO_DE_CORTESIA: ["permiso"],
  VENTAS_COMPENSAR_SIN_FACTURA: ["numero"],
  VENTAS_COMPENSAR_SIN_AUTORIZAR: ["numero"],
  VENTAS_COMPENSAR_FACTURA_RECHAZADA: ["numero"],
  VENTAS_COMPENSAR_FACTURA_ANULADA: ["numero"],
} as const satisfies Partial<Record<keyof typeof CLAVES_DE_ERRORES_DE_VENTAS, readonly string[]>>;

export type CodigoDeVentas = keyof typeof CLAVES_DE_ERRORES_DE_VENTAS;
