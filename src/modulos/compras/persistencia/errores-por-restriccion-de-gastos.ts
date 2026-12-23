/**
 * Restricción de la base → error de negocio de lo que nació en 0129 (rubros de gasto, naturaleza y período del comprobante, rubro del renglón e imputación por sucursal) y de 0137 (la condición de IVA con que se calculó el crédito y el motivo del cambio de condición: invariantes que el caso de uso ya valida), parte de
 * `ERRORES_DE_COMPRAS_POR_RESTRICCION` en su propio archivo (para no pasar del tope de líneas); acá también `cp_sucursal_de_carga_fkey` (0147, la fija el servidor con el alcance ya validado de quien carga: ningún caso de uso la provoca). La prueba `compras-persistencia.test.ts` exige que no falte ninguna ni sobre una que no existe.
 * `RUBRO_DE_GASTO_YA_EXISTE` (la carrera de dos altas del mismo nombre) y `RUBRO_DE_GASTO_INACTIVO` (la carrera de registrar un gasto con un rubro mientras otra sesión lo desactiva) son las que un caso de uso puede
 * provocar por una razón de negocio; el resto son invariantes que el caso de uso ya valida antes de escribir: salen como el error de persistencia tipado, nunca disfrazadas.
 */
export const ERRORES_DE_GASTOS_POR_RESTRICCION: Readonly<Record<string, string>> = {
  cp_condicion_a_la_fecha_ck: "NO_TRADUCIDA",
  cp_gasto_completo_ck: "NO_TRADUCIDA",
  cp_gasto_renglones_sin_rubro: "NO_TRADUCIDA",
  cp_gasto_sin_imputacion: "NO_TRADUCIDA",
  cp_mercaderia_con_imputacion: "NO_TRADUCIDA",
  cp_mercaderia_con_rubro: "NO_TRADUCIDA",
  cp_motivo_condicion_ck: "NO_TRADUCIDA",
  cp_motivo_condicion_hay_ck: "NO_TRADUCIDA",
  cp_sucursal_de_carga_fkey: "NO_TRADUCIDA",
  cp_motivo_diferencia_ck: "NO_TRADUCIDA",
  cp_motivo_diferencia_hay_ck: "NO_TRADUCIDA",
  cp_naturaleza_ck: "NO_TRADUCIDA",
  cp_naturaleza_nivel_ck: "NO_TRADUCIDA",
  cp_nivel_gasto_ck: "NO_TRADUCIDA",
  cp_periodo_ck: "NO_TRADUCIDA",
  cp_regla_de_reparto_ck: "NO_TRADUCIDA",
  imputacion_de_comprobante_comprobante_fkey: "NO_TRADUCIDA",
  imputacion_de_comprobante_empresa_id_fkey: "NO_TRADUCIDA",
  imputacion_de_comprobante_no_suma_cien: "NO_TRADUCIDA",
  imputacion_de_comprobante_numero_ck: "NO_TRADUCIDA",
  imputacion_de_comprobante_pkey: "NO_TRADUCIDA",
  imputacion_de_comprobante_porcentaje_ck: "NO_TRADUCIDA",
  imputacion_de_comprobante_sucursal_fkey: "NO_TRADUCIDA",
  imputacion_de_comprobante_sucursal_uk: "NO_TRADUCIDA",
  linea_de_comprobante_concepto_ck: "NO_TRADUCIDA",
  linea_de_comprobante_concepto_fkey: "NO_TRADUCIDA",
  linea_de_comprobante_rubro_inactivo: "RUBRO_DE_GASTO_INACTIVO",
  rubro_de_gasto_codigo_ck: "NO_TRADUCIDA",
  rubro_de_gasto_creado_por_fkey: "NO_TRADUCIDA",
  rubro_de_gasto_empresa_id_fkey: "NO_TRADUCIDA",
  rubro_de_gasto_id_empresa_uk: "NO_TRADUCIDA",
  rubro_de_gasto_identidad_inmutable: "NO_TRADUCIDA",
  rubro_de_gasto_nombre_ck: "NO_TRADUCIDA",
  rubro_de_gasto_nombre_clave_ck: "NO_TRADUCIDA",
  rubro_de_gasto_nombre_uk: "RUBRO_DE_GASTO_YA_EXISTE",
  rubro_de_gasto_pkey: "NO_TRADUCIDA",
};
