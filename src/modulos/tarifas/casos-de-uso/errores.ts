import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";

/**
 * Los errores de negocio de las tarifas (T2 de Reservas). Cada uno es un código estable (no un texto): la pantalla lo traduce con los textos aprobados; los que no tienen texto aprobado
 * salen con el genérico. Una restricción de la base que un caso no declara sale como el error de persistencia tipado.
 */
export type ErrorDeTarifas =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "SUCURSAL_NO_ENCONTRADA"
  | "IDENTIFICADOR_INVALIDO"
  | "FILTRO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "VERSION_DESACTUALIZADA"
  | "TARIFA_EN_GUARDADO"
  | "NOMBRE_INVALIDO"
  | "UNIDAD_DE_COBRO_INVALIDA"
  | "REDONDEO_INVALIDO"
  | "TARIFA_NO_ENCONTRADA"
  | "TARIFA_YA_EXISTE"
  | "RANGO_DE_NOCHES_INVALIDO"
  | "PERIODO_SUPERPUESTO"
  | "PERIODO_NO_ENCONTRADO"
  | "PERIODO_DADO_DE_BAJA"
  | "VALORES_INVALIDOS"
  | "OCUPACION_INVALIDA"
  | "IMPORTE_INVALIDO"
  | "VALOR_INVALIDO"
  | "CUANDO_INVALIDO"
  | "TIPO_DE_REGLA_INVALIDO"
  | "TIPO_NO_ENCONTRADO"
  | "PRODUCTO_NO_VENDIBLE"
  | "CONCEPTO_INVALIDO"
  | "CONCEPTO_YA_ESTA"
  | "CONCEPTO_NO_ENCONTRADO"
  | "CONCEPTO_NO_ESTA_EN_LA_TARIFA"
  | "ULTIMO_CONCEPTO_BASE"
  | "ARMADO_NO_ENCONTRADO"
  | "REGLA_NO_ENCONTRADA"
  | "FECHA_INVALIDA"
  | "FERIADO_YA_EXISTE"
  | "FERIADO_NO_ENCONTRADO"
  | "TARIFA_PAUSADA"
  | "TARIFA_COMPARTIDA"
  | "TIPOS_SIN_ASIGNAR"
  | "DESTINOS_INVALIDOS"
  | "DEMASIADAS_SUCURSALES"
  | "DEMASIADOS_PRECIOS"
  | "PERSONAS_INVALIDAS";
