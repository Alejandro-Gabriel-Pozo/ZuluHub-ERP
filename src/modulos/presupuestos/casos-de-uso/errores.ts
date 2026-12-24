import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ErrorDeContenido } from "../dominio/contenido";

/** Los errores de negocio de Presupuestos: códigos estables (no textos). La pantalla (P3) los traducirá con textos aprobados. */
export type ErrorDePresupuestos =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeContenido
  | "IDENTIFICADOR_INVALIDO"
  | "FILTRO_INVALIDO"
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "SUCURSAL_NO_ENCONTRADA"
  | "CLIENTE_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "PRESUPUESTO_NO_ENCONTRADO"
  | "VERSION_DESACTUALIZADA"
  | "ESTADO_NO_LO_PERMITE"
  | "FALTA_CONFIRMAR_VENCIDO"
  | "IMAGEN_INVALIDA"
  | "ALMACEN_NO_DISPONIBLE"
  | "FALTA_PLANTILLA"
  | "FALTAN_DATOS_FISCALES"
  | "ARCHIVO_INVALIDO"
  | "DEMASIADAS_REVISIONES";
