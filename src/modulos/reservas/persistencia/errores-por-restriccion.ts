/**
 * Restricción de la base → error de negocio (ADR-004) de los tipos de habitación y las habitaciones (0168). Una prueba compara este mapa con las restricciones reales de las cuatro
 * tablas y con las que lanzan sus disparadores: no puede faltar ni sobrar ninguna. `NO_TRADUCIDA`: red de seguridad sin error de negocio (la decide antes el dominio o el caso de uso);
 * sale como el `ErrorDePersistencia` tipado que ya es, nunca disfrazada.
 */
export const ERRORES_DE_RESERVAS_POR_RESTRICCION: Readonly<Record<string, string>> = {
  // El tipo de habitación.
  categoria_de_recurso_pkey: "NO_TRADUCIDA",
  categoria_id_empresa_uk: "NO_TRADUCIDA",
  categoria_id_empresa_sucursal_uk: "NO_TRADUCIDA",
  categoria_empresa_fkey: "NO_TRADUCIDA",
  categoria_sucursal_fkey: "SUCURSAL_NO_ENCONTRADA",
  categoria_creada_por_fkey: "NO_TRADUCIDA",
  categoria_nombre_ck: "NOMBRE_INVALIDO",
  categoria_encuadre_ck: "ENCUADRE_INVALIDO",
  // Índice único: el nombre por sucursal sin distinguir mayúsculas.
  categoria_nombre_uk: "TIPO_YA_EXISTE",
  // Su capacidad, con vigencia.
  capacidad_de_categoria_pkey: "NO_TRADUCIDA",
  capacidad_vigencia_uk: "CAPACIDAD_YA_CARGADA",
  capacidad_empresa_fkey: "NO_TRADUCIDA",
  capacidad_categoria_fkey: "TIPO_NO_ENCONTRADO",
  capacidad_cargada_por_fkey: "NO_TRADUCIDA",
  capacidad_fecha_ck: "FECHA_INVALIDA",
  capacidad_cotas_ck: "CAPACIDAD_INVALIDA",
  capacidad_personas_ck: "CAPACIDAD_INVALIDA",
  // La habitación.
  recurso_pkey: "NO_TRADUCIDA",
  recurso_id_empresa_uk: "NO_TRADUCIDA",
  recurso_id_empresa_sucursal_uk: "NO_TRADUCIDA",
  recurso_empresa_fkey: "NO_TRADUCIDA",
  recurso_sucursal_fkey: "SUCURSAL_NO_ENCONTRADA",
  recurso_creado_por_fkey: "NO_TRADUCIDA",
  recurso_modelo_ck: "NO_TRADUCIDA",
  recurso_nombre_ck: "NOMBRE_INVALIDO",
  recurso_horas_ck: "HORA_INVALIDA",
  recurso_fechas_ck: "FECHA_INVALIDA",
  recurso_nombre_uk: "HABITACION_YA_EXISTE",
  // El tipo de cada habitación, con vigencia.
  categoria_del_recurso_pkey: "NO_TRADUCIDA",
  categoria_del_recurso_vigencia_uk: "TIPO_YA_ASIGNADO",
  categoria_del_recurso_empresa_fkey: "NO_TRADUCIDA",
  categoria_del_recurso_recurso_fkey: "HABITACION_NO_ENCONTRADA",
  categoria_del_recurso_categoria_fkey: "TIPO_NO_ENCONTRADO",
  categoria_del_recurso_asignada_por_fkey: "NO_TRADUCIDA",
  categoria_del_recurso_fecha_ck: "FECHA_INVALIDA",
  // Los lanzan los disparadores de alta y de cambio.
  categoria_persona_del_contexto: "NO_TRADUCIDA",
  categoria_nace_activa: "NO_TRADUCIDA",
  capacidad_persona_del_contexto: "NO_TRADUCIDA",
  recurso_persona_del_contexto: "NO_TRADUCIDA",
  recurso_nace_activo: "NO_TRADUCIDA",
  categoria_del_recurso_persona_del_contexto: "NO_TRADUCIDA",
  categoria_del_recurso_tipo_activo: "TIPO_INACTIVO",
  categoria_inmutable: "NO_TRADUCIDA",
  recurso_inmutable: "NO_TRADUCIDA",
  // Los disparadores diferidos que se registran como restricciones.
  categoria_con_capacidad: "NO_TRADUCIDA",
  recurso_con_tipo: "NO_TRADUCIDA",
};
