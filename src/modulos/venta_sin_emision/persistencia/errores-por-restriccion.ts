/**
 * Restricción de la base → error de negocio (ADR-004) de puntos de venta externos y conceptos (0154). Un test compara este mapa con las restricciones reales de las tablas y con las
 * que lanzan sus disparadores: no puede faltar ni sobrar ninguna. `NO_TRADUCIDA`: restricción de red de seguridad sin error de negocio (la decide antes el dominio o el caso de uso);
 * sale como el `ErrorDePersistencia` tipado que ya es, nunca disfrazada.
 */
export const ERRORES_DE_VENTA_SIN_EMISION_POR_RESTRICCION: Readonly<Record<string, string>> = {
  // Puntos de venta externos.
  punto_de_venta_externo_pkey: "NO_TRADUCIDA",
  pve_id_empresa_uk: "NO_TRADUCIDA",
  pve_id_sucursal_uk: "NO_TRADUCIDA",
  pve_clave_uk: "NO_TRADUCIDA",
  pve_numero_activo_uk: "PUNTO_YA_EXISTE",
  pve_emisor_fkey: "EMISOR_NO_ENCONTRADO",
  pve_sucursal_fkey: "SUCURSAL_NO_ENCONTRADA",
  punto_de_venta_externo_empresa_id_fkey: "NO_TRADUCIDA",
  punto_de_venta_externo_creado_por_fkey: "NO_TRADUCIDA",
  punto_de_venta_externo_desactivado_por_fkey: "NO_TRADUCIDA",
  punto_de_venta_externo_reactivado_por_fkey: "NO_TRADUCIDA",
  pve_numero_ck: "PUNTO_NUMERO_INVALIDO",
  pve_estado_ck: "NO_TRADUCIDA",
  pve_clave_ck: "NO_TRADUCIDA",
  pve_desactivacion_ck: "NO_TRADUCIDA",
  pve_reactivacion_ck: "NO_TRADUCIDA",
  // Los lanza el disparador de transición del punto.
  punto_de_venta_externo_inmutable: "NO_TRADUCIDA",
  punto_de_venta_externo_rastro: "NO_TRADUCIDA",
  // Número inicial por tipo.
  numero_inicial_de_punto_externo_pkey: "NO_TRADUCIDA",
  numero_inicial_de_punto_externo_empresa_id_fkey: "NO_TRADUCIDA",
  nipe_punto_fkey: "PUNTO_NO_ENCONTRADO",
  nipe_tipo_ck: "TIPO_INVALIDO",
  nipe_numero_ck: "NUMERO_INICIAL_INVALIDO",
  numero_inicial_de_punto_externo_inmutable: "NO_TRADUCIDA",
  numero_inicial_de_punto_externo_congelado: "NUMERO_INICIAL_CONGELADO",
  // Conceptos.
  concepto_de_venta_cargada_pkey: "NO_TRADUCIDA",
  concepto_de_venta_cargada_empresa_id_fkey: "NO_TRADUCIDA",
  concepto_de_venta_cargada_creado_por_fkey: "NO_TRADUCIDA",
  cvc_id_empresa_uk: "NO_TRADUCIDA",
  cvc_nombre_uk: "CONCEPTO_YA_EXISTE",
  cvc_clave_uk: "NO_TRADUCIDA",
  cvc_nombre_ck: "CONCEPTO_NOMBRE_INVALIDO",
  cvc_nombre_clave_ck: "NO_TRADUCIDA",
  cvc_alicuota_ck: "ALICUOTA_INVALIDA",
  cvc_clave_ck: "NO_TRADUCIDA",
};
