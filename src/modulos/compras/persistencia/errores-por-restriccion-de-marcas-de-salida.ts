/**
 * Restricción de la base → error de negocio de lo que nació en 0135 (la marca «Esa salida ya tiene factura», Compras GS-MARCA), parte de `ERRORES_DE_COMPRAS_POR_RESTRICCION` en su propio archivo. La prueba
 * `compras-persistencia.test.ts` exige que no falte ninguna ni sobre una que no existe.
 * Las que un caso de uso puede provocar por una razón de negocio: `SALIDA_YA_MARCADA` (dos marcas a la vez de la misma salida: gana una, la otra choca con la clave primaria de la marca vigente), `MARCA_YA_ANULADA`
 * (dos anulaciones a la vez de la misma marca) y `SALIDA_NO_CANDIDATA` (la salida se anuló mientras se la marcaba). El resto son invariantes que el caso de uso ya valida antes de escribir.
 */
export const ERRORES_DE_MARCAS_DE_SALIDA_POR_RESTRICCION: Readonly<Record<string, string>> = {
  salida_de_dinero_con_gasto_pkey: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_empresa_id_fkey: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_registrado_por_fkey: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_clave_uk: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_anula_a_uk: "MARCA_YA_ANULADA",
  salida_de_dinero_con_gasto_salida_fkey: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_comprobante_fkey: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_anula_fkey: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_acto_ck: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_motivo_ck: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_clave_ck: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_huella_ck: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_forma_ck: "NO_TRADUCIDA",
  // Los lanzan los disparadores de la tabla (`salida_de_dinero_con_gasto_validar`): son la red de seguridad de la base.
  salida_de_dinero_con_gasto_salida_invalida: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_salida_anulada: "SALIDA_NO_CANDIDATA",
  salida_de_dinero_con_gasto_solo_de_gasto: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_gasto_anulado: "NO_TRADUCIDA",
  salida_de_dinero_con_gasto_anulacion_invalida: "NO_TRADUCIDA",
  salida_marcada_pkey: "SALIDA_YA_MARCADA",
  salida_marcada_empresa_id_fkey: "NO_TRADUCIDA",
  salida_marcada_marca_uk: "NO_TRADUCIDA",
  salida_marcada_salida_fkey: "NO_TRADUCIDA",
  salida_marcada_marca_fkey: "NO_TRADUCIDA",
  salida_marcada_solo_por_disparadores: "NO_TRADUCIDA",
};
