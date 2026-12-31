import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de negocio de compras N1 y N2 (ADR-016): lo ÚNICO que sale hacia la pantalla cuando un caso de uso de compras no puede completarse por una regla
 * del negocio. Cada uno tiene su texto en el catálogo (`compras.error.*`, fuente en `catalogo-compras.ts`: `compra.html` y `orden.html`, aprobados el 09/11/2026); lo que esa
 * maqueta no redacta sale como el genérico «Esta acción no está permitida» (interfaz sobria, dueño 30/10/2026). Cómo se llega de un error del módulo a uno de estos lo decide
 * `src/composicion/errores-de-compras.ts` (tabla exhaustiva por tipo).
 *
 * Previene: que un error de compras sin traducir se muestre crudo o se vuelva un fallo inesperado que esconde qué corregir. Chequeo: `respuesta.test.ts` (todo código tiene su
 * texto) y `errores-de-compras.test.ts` (todo error del módulo se traduce).
 */
export const CLAVES_DE_ERRORES_DE_COMPRAS = {
  COMPRAS_REMITO_REPETIDO: "compras.error.remito_ya_registrado",
  COMPRAS_FACTURA_REPETIDA: "compras.error.comprobante_ya_registrado",
  COMPRAS_PUNTO_DE_VENTA_NO_DECLARADO: "compras.error.punto_de_venta_no_declarado",
  COMPRAS_CANTIDAD_INVALIDA: "compras.error.cantidad_invalida",
  COMPRAS_PRECIO_INVALIDO: "compras.error.precio_invalido",
  COMPRAS_PROVEEDOR_NO_ENCONTRADO: "compras.error.proveedor_no_encontrado",
  COMPRAS_NOTA_CON_PAGO: "compras.error.nota_con_pago",
  // Anular una devolución que una nota de crédito cubre (DEC-COM-283).
  COMPRAS_DEVOLUCION_CON_NOTA: "compras.error.devolucion_con_nota",
  // Rubros de gasto (GS-1, DEC-COM-026): el nombre ya está en uso.
  COMPRAS_RUBRO_YA_EXISTE: "compras.rubro.ya_existe",
  // Gastos (GS-2, DEC-COM-029): la imputación por sucursal no suma 100.
  COMPRAS_GASTO_IMPUTACION_INVALIDA: "compras.gasto.suma_de_porcentajes",
  // Gasto en rubros por porcentaje (DEC-COM-296): a un rubro le quedaría $ 0,00.
  COMPRAS_GASTO_RUBRO_SIN_IMPORTE: "compras.gasto.rubro_sin_importe",
  // Gastos (GS-3, DEC-COM-036): alguien ajustó la imputación mientras se la miraba.
  COMPRAS_GASTO_IMPUTACION_CAMBIO: "compras.gasto.imputacion_cambio",
  // La planilla pasa el tope y no se genera: lo dice (dueño, 29/12, DEC-COM-278 y DEC-COM-299).
  COMPRAS_RESULTADO_DEMASIADO_GRANDE: "compras.exportacion.demasiado_grande",
  // Ajuste de saldo con un reintegro vigente (dueño 29/12: «el mensaje lo dice»; DEC-COM-297).
  COMPRAS_AJUSTE_CON_REINTEGRO: "compras.cuenta.error_ajuste_con_reintegro",
  // Reintegro mayor que lo que queda del saldo a favor (DEC-COM-297).
  COMPRAS_REINTEGRO_SUPERA_EL_SALDO: "compras.cuenta.error_reintegro_supera_el_saldo",
  // Motivos que la persona puede corregir (DEC-PAN-122): cada uno con su texto.
  COMPRAS_FACTURA_NO_CORRESPONDE_AL_NIVEL: "compras.error.factura_no_corresponde_al_nivel",
  COMPRAS_CUIT_REQUERIDO: "compras.error.cuit_requerido",
  COMPRAS_CUIT_INVALIDO: "compras.error.cuit_invalido",
  COMPRAS_ALICUOTA_REQUERIDA: "compras.error.alicuota_requerida",
  COMPRAS_FACTURA_REQUERIDA: "compras.error.factura_requerida",
  COMPRAS_LINEAS_REQUERIDAS: "compras.error.lineas_requeridas",
  COMPRAS_LINEA_SIN_PRECIO: "compras.error.linea_sin_precio",
  COMPRAS_FECHA_INVALIDA: "compras.error.fecha_invalida",
  // El libro es del CUIT: hay que ver todas las sucursales (no es un permiso).
  COMPRAS_LIBRO_DE_TODA_LA_EMPRESA: "compras.error.libro_de_toda_la_empresa",
  COMPRAS_MEDIOS_NO_SUMAN: "compras.error.medios_no_suman",
  COMPRAS_NADA_PARA_PAGAR: "compras.error.nada_para_pagar",
  COMPRAS_DEPOSITO_A_ELEGIR: "compras.error.deposito_a_elegir",
  COMPRAS_NIVEL_SIN_ORDEN_Y_RECEPCION: "compras.error.nivel_sin_orden_y_recepcion",
  COMPRAS_CAJA_CERRADA: "compras.error.caja_cerrada",
  COMPRAS_CAJA_EN_CIERRE: "compras.error.caja_en_cierre",
  // Anular efectivo de una caja que ya cerró (DEC-COM-216): explica por qué y cómo se corrige.
  COMPRAS_ANULAR_CON_CAJA_CERRADA: "compras.error.anular_con_caja_cerrada",
  COMPRAS_CAJA_NO_DISPONIBLE: "compras.error.caja_no_disponible",
  // Crédito fiscal por fecha (COM-03b, DEC-COM-136): la condición de IVA a la fecha del comprobante es distinta de la del período elegido y falta el motivo.
  COMPRAS_MOTIVO_DE_CONDICION_REQUERIDO: "compras.error.motivo_de_condicion_requerido",
  // Aviso que se confirma: la diferencia con el total del papel fuera del tope (DEC-COM-287).
  COMPRAS_DIFERENCIA_SIN_CONFIRMAR: "compras.error.diferencia_a_revisar",
  // El IVA impreso fuera de la tolerancia (A-68).
  COMPRAS_IVA_IMPRESO_SIN_MOTIVO: "compras.error.iva_impreso_sin_motivo",
  // Datos fiscales (COM-03b, decisión del dueño del 06/12/2026): la fecha del comprobante es anterior a la vigencia más antigua de los datos fiscales (lleva la fecha), o la empresa no cargó ninguno.
  COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES: "compras.error.fecha_anterior_a_los_datos_fiscales",
  COMPRAS_DATOS_FISCALES_SIN_CARGAR: "compras.error.datos_fiscales_sin_cargar",
  COMPRAS_CBU_INVALIDO: "compras.cuentas.cbu_invalido",
  COMPRAS_CUIT_DEL_TITULAR_INVALIDO: "compras.cuentas.cuit_del_titular_invalido",
  COMPRAS_ALIAS_INVALIDO: "compras.cuentas.alias_invalido",
  COMPRAS_CBU_CAMBIADO: "compras.cuentas.cbu_cambiado",
  COMPRAS_CBU_CON_PROBLEMA: "compras.cuentas.con_problema_bloquea",
  COMPRAS_CONTACTO_RECIEN_CAMBIADO: "compras.cuentas.contacto_bloqueado",
  COMPRAS_PAGO_EL_PEDIDO_CAMBIO: "compras.pagos.el_pedido_cambio",
  COMPRAS_ANTICIPO_EL_PEDIDO_CAMBIO: "compras.anticipos.el_pedido_cambio",
  COMPRAS_OTRO_PAGO_REGISTRADO: "compras.pagos.otro_pago_mientras_mirabas",
  // Anular una compra ya pagada (DEC-COM-286): primero se anula el pago.
  COMPRAS_ANULAR_COMPRA_PAGADA: "compras.error.anular_compra_pagada",
  COMPRAS_ACCION_NO_PERMITIDA: "compras.error.sin_permiso",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeCompras = keyof typeof CLAVES_DE_ERRORES_DE_COMPRAS;

/** Los parámetros que un código de compras lleva hacia la pantalla (los marcadores de su texto): la fecha desde la que rigen los datos fiscales, armada por el servidor (`dd/mm/aaaa`). */
export const PARAMETROS_DE_COMPRAS: Readonly<Partial<Record<CodigoDeCompras, readonly string[]>>> =
  {
    COMPRAS_FECHA_ANTERIOR_A_LOS_DATOS_FISCALES: ["fecha"],
    COMPRAS_DIFERENCIA_SIN_CONFIRMAR: ["importe"],
    COMPRAS_OTRO_PAGO_REGISTRADO: ["importe"],
  };
