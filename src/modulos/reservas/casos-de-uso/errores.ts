import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";

/**
 * Los errores de negocio de Reservas (PR-1: tipos de habitación y habitaciones; bloqueos; estadías). Cada uno es un código estable (no un texto): la pantalla lo traduce con los textos aprobados; los
 * que no tienen texto aprobado salen con el genérico. Una restricción de la base que un caso no declara sale como el error de persistencia tipado.
 */
export type ErrorDeReservas =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "SUCURSAL_NO_ENCONTRADA"
  | "IDENTIFICADOR_INVALIDO"
  | "FILTRO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "VERSION_DESACTUALIZADA"
  | "NOMBRE_INVALIDO"
  | "ENCUADRE_INVALIDO"
  | "CAPACIDAD_INVALIDA"
  | "HORA_INVALIDA"
  | "FECHA_INVALIDA"
  | "FECHA_EN_EL_PASADO"
  | "TIPO_NO_ENCONTRADO"
  | "TIPO_YA_EXISTE"
  | "TIPO_INACTIVO"
  | "TIPO_YA_ASIGNADO"
  | "CAPACIDAD_YA_CARGADA"
  | "HABITACION_NO_ENCONTRADA"
  | "HABITACION_YA_EXISTE"
  | "HABITACION_DADA_DE_BAJA"
  | "MOTIVO_INVALIDO"
  | "RANGO_DE_NOCHES_INVALIDO"
  | "RECURSO_OCUPADO"
  | "BLOQUEO_NO_ENCONTRADO"
  | "BLOQUEO_TERMINADO"
  | "ESTADIA_NO_ENCONTRADA"
  | "TITULAR_INVALIDO"
  | "CONTACTO_INVALIDO"
  | "NOTA_INVALIDA"
  | "PERSONAS_INVALIDAS"
  | "DOCUMENTO_INVALIDO"
  | "IMPORTE_INVALIDO"
  | "ESTADIA_CERRADA"
  | "TRANSICION_NO_PERMITIDA"
  | "ENTRADA_ANTES_DE_FECHA"
  | "ESTADIA_VENCIDA"
  | "NO_SHOW_ANTICIPADO"
  | "ENTRADA_YA_REGISTRADA"
  | "HABITACION_AUN_NO_ACTIVA"
  | "HABITACION_DE_OTRA_SUCURSAL";
