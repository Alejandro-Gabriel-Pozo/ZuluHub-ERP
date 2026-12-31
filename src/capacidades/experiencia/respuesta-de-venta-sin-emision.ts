import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de negocio de «Comprobantes de venta cargados» (ADR-016; CVC-3a): lo ÚNICO que sale hacia la pantalla cuando un caso de uso del módulo no puede completarse por una regla del negocio.
 * Hay doce (tres, de los tickets incluidos, DEC-VEN-131; los tres últimos, del selector de cobros): el genérico «Esta acción no está permitida» (`ventas_cargadas.error.accion_no_permitida`: interfaz sobria, dueño 30/10/2026), el aviso de un punto cuyo número ya es el de un punto del sistema
 * (F8, DEC-CVC-012) el de un concepto con nombre repetido (maqueta v14, fila 33; DEC-CVC-012), el de un número ya cargado (f7) y, desde CVC-3d-1, los dos de corregir y anular (la versión que cambió usa el código de Fiscal, sin texto nuevo): la factura con notas vigentes (f50) y el comprobante ya anulado (DEC-CVC-049). Cómo se llega de un error del módulo a uno de estos lo decide `src/composicion/errores-de-venta-sin-emision.ts`
 * (tabla exhaustiva por tipo: un error nuevo del módulo no compila hasta que se le dé su código).
 *
 * Previene: que un error del módulo sin traducir salga como «inesperado» (con referencia, como si fuera un defecto) o que se invente un texto por cada regla del dominio.
 * Chequeo: `respuesta.test.ts` (todo código tiene su texto) y `errores-de-venta-sin-emision.test.ts` (todo error del módulo se traduce).
 */
export const CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION = {
  VENTA_SIN_EMISION_ACCION_NO_PERMITIDA: "ventas_cargadas.error.accion_no_permitida",
  VENTA_SIN_EMISION_PUNTO_DEL_SISTEMA: "ventas_cargadas.error.punto_del_sistema",
  VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE: "ventas_cargadas.error.concepto_ya_existe",
  // CVC-3c-1: la carga de un número que ya está cargado en ese punto y tipo (maqueta v14, f7; DEC-CVC-012): antes salía como el genérico y el texto aprobado no llegaba a la pantalla.
  VENTA_SIN_EMISION_NUMERO_YA_CARGADO: "ventas_cargadas.error.numero_repetido",
  // CVC-3d-1: los dos de corregir y anular. Antes salían como el genérico y el texto aprobado no llegaba a la pantalla.
  VENTA_SIN_EMISION_FACTURA_CON_NOTAS: "ventas_cargadas.error.factura_con_notas",
  VENTA_SIN_EMISION_YA_ANULADO: "ventas_cargadas.error.ya_anulado",
  // 0242: los tickets a cuenta que la factura puede incluir (DEC-VEN-131).
  VENTA_SIN_EMISION_FALTA_ELEGIR_TICKETS: "ventas_cargadas.error.falta_elegir_tickets",
  VENTA_SIN_EMISION_TICKET_NO_DISPONIBLE: "ventas_cargadas.error.ticket_no_disponible",
  VENTA_SIN_EMISION_FACTURA_MENOR_QUE_TICKETS: "ventas_cargadas.error.factura_menor_que_tickets",
  // 0275 (dueño, 29/12/2026): la venta de ese cobro ya tiene factura electrónica (DEC-CVC-064).
  VENTA_SIN_EMISION_COBRO_DE_VENTA_FACTURADA: "ventas_cargadas.error.cobro_de_venta_facturada",
  // CVC-3 (selector de cobros): los tres rechazos que dicen qué hacer.
  VENTA_SIN_EMISION_COBRO_YA_VINCULADO: "ventas_cargadas.error.cobro_ya_vinculado",
  VENTA_SIN_EMISION_COBRO_EN_NOTA_DE_CREDITO: "ventas_cargadas.error.cobro_en_nota_de_credito",
  VENTA_SIN_EMISION_UNICO_COBRO: "ventas_cargadas.error.unico_cobro",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeVentaSinEmision = keyof typeof CLAVES_DE_ERRORES_DE_VENTA_SIN_EMISION;
