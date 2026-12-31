import type { AvisoDeCajaBajoCero } from "./puertos-de-caja";
import type { DiferenciaSinConfirmar } from "../dominio/diferencia-del-total";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ErrorDeClientes } from "../../clientes/publico";
import type { ErrorDeStock } from "../../stock/publico";
import type { ErrorDeComprobante } from "../dominio/comprobante";
import type { ErrorDeFactura } from "../dominio/factura";
import type { ErrorDeFacturaSeparada } from "../dominio/conciliacion-separada";
import type { ErrorDeControl } from "../dominio/control-de-recepcion";
import type { ErrorDeCorreccion } from "../dominio/correccion";
import type { ErrorDeCorreccionDeLoRecibido } from "../dominio/correccion-de-lo-recibido";
import type { ErrorDeVinculo } from "../dominio/orden-de-compra";
import type { ErrorDeResolucion, ErrorDeTolerancia } from "../dominio/diferencias";
import type { ErrorDeLosMedios, ErrorDePago, ErrorDeSalidaDeCaja } from "../dominio/pago";
import type { ErrorDeLinea } from "../dominio/calcular-linea";

/**
 * Los errores con nombre de los comandos de compras (E9 §3.2 a §3.6): lista cerrada de TODO el módulo; cada comando devuelve un subconjunto y su contrato
 * público es el que documenta su caso de uso. Los de la base (restricciones) se traducen con `ERRORES_DE_COMPRAS_POR_RESTRICCION`, y una prueba exige que
 * cada código de ese mapa figure acá. Los de stock y del directorio pasan tal cual (el llamador ve el motivo original).
 */
export const CODIGOS_DE_ERROR_DE_COMPRAS = [
  "IDENTIFICADOR_INVALIDO",
  "CLAVE_REUTILIZADA",
  "VERSION_DESACTUALIZADA",
  "CURSOR_INVALIDO",
  "PROVEEDOR_NO_ENCONTRADO",
  "SUCURSAL_NO_ENCONTRADA",
  "DEPOSITO_NO_ENCONTRADO",
  "DEPOSITO_A_ELEGIR",
  "PRODUCTO_NO_ENCONTRADO",
  "PRODUCTO_NO_COMPRABLE",
  "PRESENTACION_NO_ENCONTRADA",
  "RENGLONES_INVALIDOS",
  "PUNTO_DE_VENTA_INVALIDO",
  "PUNTO_DE_VENTA_NO_DECLARADO",
  "FACTURA_NO_CORRESPONDE_AL_NIVEL",
  "FACTURA_REQUERIDA",
  "COMPRA_SIMPLE_NO_LLEVA_FACTURA",
  "TIPO_DE_COMPROBANTE_INVALIDO",
  "NUMERO_DE_COMPROBANTE_INVALIDO",
  "FECHA_INVALIDA",
  "CUIT_REQUERIDO_EN_PRIMERA_FACTURA",
  "PROVEEDOR_CON_OTRO_DOCUMENTO",
  "MONEDA_NO_SOPORTADA",
  "PEDIDO_NO_ENCONTRADO",
  "PEDIDO_YA_RESUELTO",
  "PEDIDO_YA_PENDIENTE",
  "NIVEL_INVALIDO",
  "RECEPCION_NO_ENCONTRADA",
  "RECEPCION_YA_ANULADA",
  "COMPRA_CONSUMIDA",
  "MOTIVO_REQUERIDO",
  "COMPROBANTE_NO_ENCONTRADO",
  "COMPROBANTE_ANULADO",
  "COMPROBANTE_NO_PAGABLE",
  "MEDIO_INVALIDO",
  "LA_SUMA_DE_LOS_MEDIOS_NO_ES_EL_TOTAL",
  "NADA_PARA_PAGAR",
  "REEMPLAZO_DE_FACTURA_NO_ANULADA",
  "REEMPLAZO_DE_OTRO_PROVEEDOR",
  "NOTA_DE_CREDITO_CON_PAGO",
  "NOTA_DE_DEBITO_DE_FACTURA_ANULADA",
  "NOTA_DE_DEBITO_DE_OTRO_PROVEEDOR",
  "NOTA_DE_DEBITO_SIN_FACTURA",
  "NOTA_DE_DEBITO_NO_ENCONTRADA",
  "SALIDA_DE_CAJA_INVALIDA",
  "SALIDA_DE_CAJA_SOLO_EN_EFECTIVO",
  "CAJA_NO_ENCONTRADA",
  "CAJA_INACTIVA",
  "CAJA_DE_OTRA_SUCURSAL",
  "SIN_SESION_ABIERTA",
  "CAJA_EN_CIERRE",
  "JORNADA_DE_CAJA_NO_ABIERTA",
  "CAJA_SIN_EFECTIVO_SUFICIENTE",
  "EGRESO_DE_CAJA_RECHAZADO",
  "EGRESO_DE_CAJA_NO_ANULABLE",
  // Anular un movimiento de efectivo de una caja que ya cerró (DEC-0318): no vuelve sola, se corrige con un ajuste.
  "CAJA_CERRADA_PARA_ANULAR",
  "LINEA_SIN_PRECIO",
  "SIN_CAMBIOS",
  "PAGO_NO_ENCONTRADO",
  "PAGO_YA_ANULADO",
  "ADJUNTO_NO_ENCONTRADO",
  "ADJUNTO_YA_ANULADO",
  "ADJUNTO_TOPE",
  "ARCHIVO_NO_SUBIDO",
  "ARCHIVO_DISTINTO_DE_LO_PEDIDO",
  "ARCHIVO_TIPO_NO_ADMITIDO",
  "ARCHIVO_TAMANO_INVALIDO",
  "ARCHIVO_HUELLA_INVALIDA",
  "ALMACEN_NO_DISPONIBLE",
  "PEDIDO_DE_PAGO_NO_ENCONTRADO",
  "PEDIDO_DE_PAGO_YA_ANULADO",
  "PEDIDO_DE_PAGO_INVALIDO",
  "PEDIDO_DE_PAGO_CLAVE_REUTILIZADA",
  "PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE",
  "PEDIDO_DE_PAGO_EXCEDE_EL_SALDO",
  "PEDIDO_DE_PAGO_ARCHIVOS_EXCEDEN",
  "DESTINATARIO_INVALIDO",
  "DESTINATARIO_NO_CONFIGURADO",
  "CBU_INVALIDO",
  "CUIT_DEL_TITULAR_INVALIDO",
  "ALIAS_INVALIDO",
  "CUENTA_INVALIDA",
  "CUENTA_NO_ENCONTRADA",
  "CUENTA_CAMBIADA",
  "CUENTA_CON_PROBLEMA",
  "CONTACTO_INVALIDO",
  "CONTACTO_RECIEN_CAMBIADO",
  "PEDIDO_DE_PAGO_NO_REBOTADO",
  "PEDIDO_DE_PAGO_SIN_DATOS_PENDIENTES",
  "PAGO_PIDE_RESPUESTA_DEL_PEDIDO",
  "PAGO_EL_PEDIDO_CAMBIO",
  "ANTICIPO_EL_PEDIDO_CAMBIO",
  "CONCILIACION_YA_ANULADA",
  "CANTIDAD_ASIGNADA_EXCEDE_LO_RECIBIDO",
  "CANTIDAD_ASIGNADA_EXCEDE_LO_FACTURADO",
  "RECEPCION_SEPARADA_NO_CORRESPONDE_AL_NIVEL",
  "RECEPCION_YA_CONFIRMADA",
  "DEPOSITO_DE_CALIDAD_NO_CONFIGURADO",
  "ASIGNACIONES_INVALIDAS",
  "ASIGNACION_NO_CONCILIABLE",
  "ASIGNACION_DE_OTRO_PRODUCTO",
  "CONCILIACION_NO_ENCONTRADA",
  "COMPROBANTE_CONCILIADO",
  "ORDEN_NO_CORRESPONDE_AL_NIVEL",
  "ORDEN_NO_ENCONTRADA",
  "ORDEN_NO_ES_BORRADOR",
  "ORDEN_NO_ESTA_PEDIDA",
  "ORDEN_YA_CERRADA",
  "ORDEN_CON_RECEPCIONES",
  "ORDEN_CON_RECEPCIONES_PENDIENTES",
  "DIFERENCIA_NO_ENCONTRADA",
  "DIFERENCIA_YA_RESUELTA",
  "DIFERENCIA_ANULADA",
  "DIFERENCIA_NO_ESPERA_DOCUMENTO",
  "DIFERENCIA_SIN_IMPORTE",
  "DIFERENCIA_CON_DOCUMENTO_VINCULADO",
  "DOCUMENTO_NO_ENCONTRADO",
  "DOCUMENTO_NO_VIGENTE",
  "DOCUMENTO_DE_OTRO_PROVEEDOR",
  "DOCUMENTO_DE_OTRA_CLASE",
  "DOCUMENTO_EN_SENTIDO_CONTRARIO",
  "DOCUMENTO_DE_OTRO_ARTICULO",
  "DOCUMENTO_SIN_SALDO",
  "DOCUMENTO_YA_VINCULADO",
  "VINCULO_SUPERA_LA_DIFERENCIA",
  "VINCULO_SUPERA_LO_DEVUELTO",
  "MOTIVO_DE_DEVOLUCION_INVALIDO",
  "DEVOLUCION_EXCEDE_LO_RECIBIDO",
  "DEVOLUCION_DE_OTRO_PROVEEDOR",
  "DEVOLUCION_DE_OTRO_PRODUCTO",
  "DEVOLUCION_DE_RECEPCION_NO_CONFIRMADA",
  "DEVOLUCION_NO_ENCONTRADA",
  // Otra nota de crédito vigente ya cubre la devolución (0221).
  "DEVOLUCION_YA_CUBIERTA",
  // Anular una devolución que una nota vigente cubre (DEC-COM-283): primero se anula la nota.
  "DEVOLUCION_CUBIERTA_POR_NOTA",
  "NOTA_DE_CREDITO_NO_ENCONTRADA",
  "NOTA_DE_CREDITO_SIN_FACTURA",
  "NOTA_DE_CREDITO_DE_FACTURA_ANULADA",
  "NOTA_DE_CREDITO_DE_OTRO_PROVEEDOR",
  "NOTA_DE_CREDITO_EXCEDE_LA_FACTURA",
  "COMPROBANTE_CON_NOTA_DE_CREDITO",
  "ORDEN_DE_OTRO_PROVEEDOR",
  "LINEA_DE_ORDEN_DE_OTRO_PRODUCTO",
  "LINEA_DE_ORDEN_RETIRADA",
  "RECEPCION_EXCEDE_LA_ORDEN",
  "RECEPCION_EXCEDE_LA_ORDEN_SIN_CONFIRMAR",
  "RECEPCION_NO_CONFIRMADA",
  "CORRECCION_BAJO_LO_CONCILIADO",
  "CORRECCION_BAJO_LO_DEVUELTO",
  "CORRECCION_NO_SOPORTADA_PARA_LA_LINEA",
  "COSTO_YA_TOMADO",
  "LIBRO_DE_SALDOS_RECHAZADO",
  "ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO",
  "ASIENTO_DEL_PAGO_NO_ENCONTRADO",
  "ASIENTO_DE_LA_NOTA_NO_ENCONTRADO",
  "LINEA_NO_CONCILIADA_ENTERA",
  "COSTO_SIN_FACTURA_UNICA",
  "EXPORTACION_DEMASIADO_GRANDE",
  "RUBRO_DE_GASTO_NO_ENCONTRADO",
  "RUBRO_DE_GASTO_YA_EXISTE",
  "RUBRO_DE_GASTO_NOMBRE_INVALIDO",
  "RUBRO_DE_GASTO_CODIGO_INVALIDO",
  "RUBRO_DE_GASTO_INACTIVO",
  "PERIODO_INVALIDO",
  "MOTIVO_DE_CONDICION_REQUERIDO",
  "DATOS_FISCALES_SIN_CARGAR",
  "MOTIVO_DE_CONDICION_NO_CORRESPONDE",
  "MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE",
  "IMPUTACION_INVALIDA",
  "REPARTO_EN_RUBROS_INVALIDO",
  "RUBRO_SIN_IMPORTE",
  "IMPUTACION_CAMBIO",
  "RETENCION_INVALIDA",
  "IMPUTACION_DE_PAGO_INVALIDA",
  "IMPUTACIONES_EXCEDEN_LO_CANCELADO",
  "ANTICIPO_APLICADO",
  "APLICACION_EXCEDE_LO_DISPONIBLE",
  "IMPORTE_DE_APLICACION_INVALIDO",
  "RETENCION_NO_ENCONTRADA",
  "RETENCION_YA_ANULADA",
  "DATOS_DE_RETENCION_CAMBIARON",
  "SALIDA_NO_ENCONTRADA",
  "SALIDA_NO_CANDIDATA",
  "MARCA_NO_ENCONTRADA",
  "MARCA_YA_ANULADA",
  "AJUSTE_INVALIDO",
  "AJUSTE_NO_ENCONTRADO",
  "AJUSTE_YA_ANULADO",
  "AJUSTE_CON_REINTEGRO",
  "REINTEGRO_INVALIDO",
  "REINTEGRO_NO_ENCONTRADO",
  "REINTEGRO_YA_ANULADO",
  "CREDITO_NO_ENCONTRADO",
  "CREDITO_NO_REINTEGRABLE",
  "INGRESO_DE_CAJA_RECHAZADO",
  "INGRESO_DE_CAJA_NO_ANULABLE",
] as const;
export type CodigoDeErrorDeCompras = (typeof CODIGOS_DE_ERROR_DE_COMPRAS)[number];

/** Anular un pago cuya caja ya cerró: hay que elegir en qué caja abierta entra el efectivo (`porque` dice qué pasó; la sucursal y el importe son los del egreso). */
export type ErrorDeDevolucion = Readonly<{
  error: "DEVOLUCION_EN_CAJA";
  porque: CodigoDeErrorDeCompras | "MODULO_NO_ACTIVO" | "MODULO_EN_SOLO_LECTURA" | "SIN_PERMISO";
  sucursalId: string;
  efectivo: string;
}>;
export type ErrorDeCompras =
  | ErrorDeAlcance
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia
  | CodigoDeErrorDeCompras
  | AvisoDeCajaBajoCero
  | ErrorDeLinea
  | ErrorDeComprobante
  | ErrorDeFactura
  | ErrorDePago
  | ErrorDeLosMedios
  | ErrorDeSalidaDeCaja
  | ErrorDeCorreccion
  | ErrorDeCorreccionDeLoRecibido
  | ErrorDeControl
  | ErrorDeVinculo
  | ErrorDeResolucion
  | ErrorDeTolerancia
  | ErrorDeFacturaSeparada
  | ErrorDeStock
  | ErrorDeClientes
  /** El remito ya está cargado: `recepcionId` es la ganadora (`null` solo si lo dijo la base, que no sabe con quién choca). */
  | Readonly<{ error: "REMITO_YA_REGISTRADO"; recepcionId: string | null }>
  | Readonly<{ error: "COMPROBANTE_YA_REGISTRADO"; comprobanteId: string | null }>
  | Readonly<{ error: "COMPROBANTE_YA_PAGADO"; pagoId: string | null }>
  | ErrorDeDevolucion
  /** La salida ya tiene una marca vigente: `marcaId` es la ganadora (`null` solo si lo dijo la base, que no sabe con quién choca). */
  | Readonly<{ error: "SALIDA_YA_MARCADA"; marcaId: string | null }>
  /** La factura tiene imputado un pago a cuenta (`pagoId` es el primero, por id): no se paga completa con `declararPago` hasta deshacerlo. */
  | Readonly<{ error: "COMPROBANTE_CON_PAGO_A_CUENTA"; pagoId: string }>
  /** El comprobante tiene imputado un pago a cuenta (`pagoId` es el primero, por id): no se anula hasta anular el pago. */
  | Readonly<{ error: "COMPROBANTE_CON_PAGOS"; pagoId: string }>
  /** La compra tiene devoluciones vigentes: `devoluciones` son sus números, de menor a mayor (`null` solo si lo dijo la base, que no sabe cuáles). Se anulan antes las devoluciones. */
  | Readonly<{ error: "COMPRA_CON_DEVOLUCIONES"; devoluciones: readonly number[] | null }>
  /** La factura ya fue reemplazada: `reemplazoId` es la nueva vigente (`null` solo si lo dijo la base, que no sabe con quién choca). */
  | Readonly<{ error: "FACTURA_YA_REEMPLAZADA"; reemplazoId: string | null }>
  | Readonly<{ error: "FUNCION_NO_INCLUIDA"; perilla: string }>
  /** La fecha del comprobante es anterior a la vigencia más antigua de los datos fiscales (COM-03b): `fecha` es esa vigencia, `dd/mm/aaaa` en hora de Argentina, armada por el servidor. */
  | Readonly<{ error: "FECHA_ANTERIOR_A_LOS_DATOS_FISCALES"; fecha: string }>
  /** Aviso que se confirma (DEC-COM-287). */
  | DiferenciaSinConfirmar
  | Readonly<{ error: "OTRO_PAGO_REGISTRADO"; importe: string }>;
