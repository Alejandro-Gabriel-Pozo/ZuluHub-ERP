import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de las pantallas «Habitaciones» y «Tipos de habitación» de Reservas (ADR-016; PR-RES-1): lo ÚNICO que sale hacia la pantalla cuando guardar no se puede por una
 * regla del negocio. Lista de permitidos: son los cuatro textos de error que el dueño aprobó con la maqueta del 11/12/2026 (DEC-RES-030) y, para «Bloqueos», el de la habitación que ya está ocupada esas noches (DEC-RES-034). Cualquier otro error del módulo (versión vieja,
 * tipo inactivo, fecha pasada, sucursal fuera de alcance…) sale con el genérico «Esta acción no está permitida» (`CATALOGO_ACCION_NO_PERMITIDA`). Cómo se llega de un error del módulo a uno
 * de estos lo decide `src/composicion/errores-de-reservas.ts`.
 * Previene: que un error de Reservas salga como «inesperado» (con referencia, como un defecto) o que se invente un texto por cada regla del dominio. Chequeo: `respuesta-de-reservas.test.ts`.
 */
export const CLAVES_DE_ERRORES_DE_RESERVAS = {
  RESERVAS_TIPO_YA_EXISTE: "reservas.error.tipo_ya_existe",
  RESERVAS_HABITACION_YA_EXISTE: "reservas.error.habitacion_ya_existe",
  RESERVAS_CAPACIDAD_INVALIDA: "reservas.error.capacidad",
  RESERVAS_YA_CARGADO: "reservas.error.ya_cargado",
  RESERVAS_HABITACION_OCUPADA: "reservas.error.habitacion_ocupada",
  RESERVAS_HABITACION_RETENIDA: "reservas.error.habitacion_retenida",
  RESERVAS_CONSULTA_CAMBIO: "reservas.error.consulta_cambio",
  RESERVAS_CONSULTA_CONTACTO: "reservas.error.consulta_contacto",
  RESERVAS_CONSULTA_FECHAS: "reservas.error.consulta_fechas",
  RESERVAS_CONSULTA_PERSONAS: "reservas.error.consulta_personas",
  RESERVAS_CONSULTA_NOMBRE: "reservas.error.consulta_nombre",
  RESERVAS_CONSULTA_MENSAJE: "reservas.error.consulta_mensaje",
  RESERVAS_CONSULTA_MOTIVO: "reservas.error.consulta_motivo",
  RESERVAS_FICHA_CON_ESE_DOCUMENTO: "reservas.error.ficha_con_ese_documento",
  RESERVAS_CLIENTES_DISTINTOS: "reservas.error.clientes_distintos",
  RESERVAS_SENA_SUPERA: "reservas.error.sena_supera",
  RESERVAS_SENA_CAMBIO: "reservas.error.sena_cambio",
  RESERVAS_SALIDA_SALDO_CAMBIO: "reservas.error.salida_saldo_cambio",
  RESERVAS_SALIDA_CON_SALDO: "reservas.error.salida_con_saldo",
  RESERVAS_COBRO_FACTURADO_A_CUENTA: "reservas.error.cobro_facturado_a_cuenta",
  RESERVAS_DESHACER_CON_PERMISO: "reservas.error.deshacer_con_permiso",
  RESERVAS_DESHACER_OCUPADA: "reservas.error.deshacer_ocupada",
  RESERVAS_DESHACER_SENA: "reservas.error.deshacer_sena",
  RESERVAS_DESHACER_CUENTA_CERRADA: "reservas.error.deshacer_cuenta_cerrada",
  RESERVAS_DESHACER_CON_FACTURA: "reservas.error.deshacer_con_factura",
  RESERVAS_DESHACER_CON_COBRO: "reservas.error.deshacer_con_cobro",
  RESERVAS_DESHACER_CON_CONSUMOS: "reservas.error.deshacer_con_consumos",
  RESERVAS_DESHACER_CON_PAGOS: "reservas.error.deshacer_con_pagos",
  RESERVAS_DESHACER_BLOQUEADA: "reservas.error.deshacer_bloqueada",
  RESERVAS_HABITACION_BLOQUEADA: "reservas.error.entrada_habitacion_bloqueada",
  RESERVAS_ENTRADA_ANTES_DE_FECHA: "reservas.error.entrada_antes_de_fecha",
  RESERVAS_DESHACER_SIN_MOTIVO: "reservas.error.deshacer_sin_motivo",
  RESERVAS_PENALIDAD_FACTURADA: "reservas.error.penalidad_facturada",
  RESERVAS_BLOQUEO_RESERVAS_CAMBIARON: "reservas.error.bloqueo_reservas_cambiaron",
  RESERVAS_BLOQUEO_TERMINADO: "reservas.error.bloqueo_terminado",
  RESERVAS_BLOQUEO_HORARIO_TERMINADO: "reservas.error.bloqueo_horario_terminado",
  RESERVAS_SENAS_APAGADAS: "reservas.error.senas_apagadas",
  RESERVAS_TIPO_DE_EMPRESA_YA_EXISTE: "reservas.error.tipo_de_empresa_ya_existe",
  RESERVAS_TIPO_DE_EMPRESA_EN_LA_SUCURSAL: "reservas.error.tipo_de_empresa_en_la_sucursal",
  RESERVAS_TIPO_DE_EMPRESA_EN_USO: "reservas.error.tipo_de_empresa_en_uso",
  RESERVAS_TIPO_CON_PRECIOS_COMPARTIDOS: "reservas.error.tipo_con_precios_compartidos",
  RESERVAS_TIPO_DE_EMPRESA_AJENO: "reservas.error.tipo_de_empresa_ajeno",
  RESERVAS_TARIFA_YA_EXISTE: "reservas.error.tarifa_ya_existe",
  RESERVAS_FERIADO_YA_EXISTE: "reservas.error.feriado_ya_existe",
  RESERVAS_TARIFA_CAMBIO: "reservas.error.tarifa_cambio",
  RESERVAS_POLITICA_CAMBIO: "reservas.error.politica_cambio",
  RESERVAS_POLITICA_OTRA_SUCURSAL: "reservas.error.politica_otra_sucursal",
  RESERVAS_TARIFA_EN_GUARDADO: "reservas.error.tarifa_en_guardado",
  RESERVAS_CONCEPTO_YA_ESTA: "reservas.error.concepto_ya_esta",
  RESERVAS_CONCEPTO_BASE: "reservas.error.concepto_base",
  RESERVAS_TEMPORADA_SUPERPUESTA: "reservas.error.temporada_superpuesta",
  RESERVAS_DEMASIADAS_SUCURSALES: "reservas.error.demasiadas_sucursales",
  RESERVAS_DEMASIADOS_PRECIOS: "reservas.error.demasiados_precios",
  // «Deshacer una seña aplicada» (en «Aplicar saldo a favor»): la seña es de una reserva; lo traduce `src/composicion/saldo-a-favor-web.ts` (DEC-CCL-071).
  RESERVAS_SENA_APLICADA_CAMBIO: "cuenta_corriente.sena_aplicada.ya_cambio",
  RESERVAS_SENA_APLICADA_CON_NOTA: "cuenta_corriente.sena_aplicada.con_nota",
  RESERVAS_SENA_APLICADA_MOTIVO: "cuenta_corriente.sena_aplicada.motivo_invalido",
} as const satisfies Record<string, ClaveDeTexto>;

/** Los marcadores del texto de cada código: sin ellos el código no sale (cae al genérico). */
export const PARAMETROS_DE_RESERVAS = {
  RESERVAS_SALIDA_SALDO_CAMBIO: ["saldo"],
  RESERVAS_COBRO_FACTURADO_A_CUENTA: ["saldo"],
} as const satisfies Partial<Record<keyof typeof CLAVES_DE_ERRORES_DE_RESERVAS, readonly string[]>>;

export type CodigoDeReservas = keyof typeof CLAVES_DE_ERRORES_DE_RESERVAS;
