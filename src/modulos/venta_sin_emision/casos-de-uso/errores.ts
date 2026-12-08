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
  | "ALICUOTA_INVALIDA"
  // CVC-2c: el comprobante.
  | "SIN_LINEAS"
  | "DEMASIADAS_LINEAS"
  | "IMPORTE_INVALIDO"
  | "TOTAL_FUERA_DE_RANGO"
  | "TOTAL_NO_CUADRA"
  | "FECHA_INVALIDA"
  | "FECHA_FUERA_DE_RANGO"
  | "PERIODO_DE_SERVICIO_INVALIDO"
  | "NUMERO_DE_COMPROBANTE_INVALIDO"
  | "FACTURA_ASOCIADA_REQUERIDA"
  | "FACTURA_ASOCIADA_NO_ADMITIDA"
  | "RECEPTOR_INVALIDO"
  | "RECEPTOR_SIN_CUIT"
  | "COBRO_INVALIDO"
  | "CAE_INVALIDO"
  | "REFERENCIA_INVALIDA"
  | "MOTIVO_INVALIDO"
  | "LETRA_NO_PERMITIDA"
  | "LETRA_NO_VERIFICABLE"
  | "TOPE_NO_DISPONIBLE"
  | "CONSUMIDOR_FINAL_SOBRE_EL_TOPE"
  | "CONCEPTO_INACTIVO"
  | "CLIENTE_NO_ENCONTRADO"
  | "MEDIO_DE_PAGO_NO_VALIDO"
  | "COMPROBANTE_NO_ENCONTRADO"
  | "COMPROBANTE_ANULADO"
  | "COMPROBANTE_NO_PENDIENTE"
  | "COMPROBANTE_YA_COMPLETADO"
  | "NUMERO_YA_CARGADO"
  | "NOTA_NO_CORRESPONDE_A_SU_FACTURA"
  | "NOTA_DE_CREDITO_SUPERA_EL_SALDO"
  | "FACTURA_CON_NOTAS_VIGENTES"
  | "LINEAS_NO_CIERRAN";
