import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";

/** Los errores de negocio de Agencias: códigos estables (no textos). La pantalla los traducirá con textos aprobados, cada uno con su salida (DEC-PAN-138). */
export type ErrorDeAgencias =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | "IDENTIFICADOR_INVALIDO"
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "PORCENTAJE_INVALIDO"
  | "IMPORTE_INVALIDO"
  | "MOTIVO_INVALIDO"
  /** El mismo id con otros datos. */
  | "CLAVE_REUTILIZADA"
  | "CLIENTE_INVALIDO"
  /** Ese cliente ya es agencia. */
  | "AGENCIA_REPETIDA"
  | "AGENCIA_NO_ENCONTRADA"
  | "AGENCIA_INACTIVA"
  | "VERSION_DESACTUALIZADA"
  | "ESTADIA_NO_ENCONTRADA"
  /** Cancelada, o no se presentó: no lleva agencia. */
  | "RESERVA_NO_VIGENTE"
  /** La habitación ya está liquidada: primero hay que anular esa liquidación. */
  | "AGENCIA_LIQUIDADA"
  /** Una habitación de la liquidación no salió, no es de esa agencia o ya está liquidada. */
  | "NADA_PARA_LIQUIDAR"
  | "ESTADIA_SIN_SALIDA"
  | "ESTADIA_SIN_ESA_AGENCIA"
  | "ESTADIA_YA_LIQUIDADA"
  /** No tiene ningún precio cargado. Si alguna vez tuvo, se vuelve a cargar en la reserva; si nunca tuvo, ya no se puede (solo queda quitarle la agencia). */
  | "ESTADIA_SIN_PRECIO"
  /** Lo que se había visto ya no es lo que da el cálculo (cambió un precio o la lista). */
  | "IMPORTE_CAMBIO"
  | "LIQUIDACION_NO_ENCONTRADA";
