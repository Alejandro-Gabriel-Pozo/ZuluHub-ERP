import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";

/**
 * Los errores de negocio de los casos de uso de puntos de venta externos y conceptos (CVC-2b). Cada uno es un código estable (no un texto): la pantalla (CVC-3) lo traduce con
 * los textos aprobados; los que no tienen texto aprobado salen con el genérico. Una restricción de la base que un caso no declara sale como el error de persistencia tipado.
 */
export type ErrorDeVentaSinEmision =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_INVALIDA"
  | "CLAVE_REUTILIZADA"
  | "VERSION_DESACTUALIZADA"
  | "PUNTO_NO_ENCONTRADO"
  | "PUNTO_YA_EXISTE"
  | "PUNTO_NUMERO_INVALIDO"
  | "PUNTO_DEL_SISTEMA_ACTIVO"
  | "PUNTO_INACTIVO"
  | "EMISOR_NO_ENCONTRADO"
  | "SUCURSAL_NO_ENCONTRADA"
  | "NUMERO_INICIAL_INVALIDO"
  | "TIPO_INVALIDO"
  | "NUMERO_INICIAL_NO_ENCONTRADO"
  | "NUMERO_INICIAL_CONGELADO"
  | "CONCEPTO_NO_ENCONTRADO"
  | "CONCEPTO_YA_EXISTE"
  | "CONCEPTO_NOMBRE_INVALIDO"
  | "ALICUOTA_INVALIDA";
