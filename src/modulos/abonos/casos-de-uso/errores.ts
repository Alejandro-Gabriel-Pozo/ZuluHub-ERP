import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";

/** Los errores de negocio de Abonos: códigos estables (no textos). La pantalla los traducirá con textos aprobados, cada uno con su salida (DEC-PAN-138). */
export type ErrorDeAbonos =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | "IDENTIFICADOR_INVALIDO"
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "SUCURSAL_NO_ENCONTRADA"
  | "MES_INVALIDO"
  | "CLIENTE_INVALIDO"
  | "PLAN_INVALIDO"
  /** El mismo id de alta con otros datos. */
  | "CLAVE_REUTILIZADA"
  /** El cliente ya tiene ese plan en alguno de esos meses. */
  | "ABONO_REPETIDO"
  | "ABONO_NO_ENCONTRADO"
  | "CUOTA_NO_ENCONTRADA"
  | "CUOTA_YA_COBRADA"
  /** El mes quedó fuera del abono (se dio de baja): esa cuota no se cobra. */
  | "CUOTA_NO_SE_COBRA"
  /** Ese cobro se anuló: para cobrar de nuevo hay que volver a abrir la cuota. */
  | "COBRO_ANULADO"
  | "VERSION_DESACTUALIZADA"
  /** Hay un mes posterior al de la baja que ya se cobró: primero hay que anular ese cobro. */
  | "ABONO_CON_MES_COBRADO";
