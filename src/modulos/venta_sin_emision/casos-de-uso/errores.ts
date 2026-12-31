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
  | "SUCURSAL_NO_ELEGIDA"
  | "COMPROBANTE_ILEGIBLE"
  | "EXPORTACION_DEMASIADO_GRANDE"
  | "IDENTIFICADOR_INVALIDO"
  | "LIMITE_INVALIDO"
  | "CURSOR_INVALIDO"
  | "FILTRO_INVALIDO"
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
  | "LINEAS_NO_CIERRAN"
  // CVC-7b: la importación de comprobantes de ARCA.
  | "ARCHIVO_INVALIDO"
  | "ARCHIVO_DISTINTO"
  | "IMPORTACION_NO_ENCONTRADA"
  // CVC-4a: el vínculo con los cobros de caja.
  | "COBROS_INVALIDOS"
  | "IMPORTE_CUBIERTO_INVALIDO"
  | "COBRO_NO_ENCONTRADO"
  | "COBRO_YA_VINCULADO"
  | "COBRO_DE_OTRA_SUCURSAL"
  /** A una nota de crédito no se le vincula plata: el ticket figuraría como facturado por una nota que lo descuenta. */
  | "COBRO_EN_NOTA_DE_CREDITO"
  | "COBRO_ANULADO"
  /** 0216: el ingreso del cobro está asentado en la cuenta de un cliente (cobranza a cuenta o seña). */
  | "COBRO_DE_CUENTA_CORRIENTE"
  /** 0275: la venta de ese cobro ya tiene factura electrónica. */
  | "COBRO_DE_VENTA_FACTURADA"
  /** 0216: la plata del cobro ya se devolvió entera. */
  | "COBRO_DEVUELTO"
  /** 0222: lo vinculado superaría el total del comprobante. */
  | "COBRO_EXCEDE_EL_TOTAL"
  | "COBRO_EXCEDIDO"
  | "COMPROBANTE_NO_VIGENTE"
  /** 0242: la factura está cargada en la cuenta corriente del cliente: se cobra por ahí, no con un cobro de caja. */
  | "COMPROBANTE_EN_CUENTA_CORRIENTE"
  /** 0242: para cargarla «a cuenta» el cliente necesita su cuenta habilitada. */
  | "CLIENTE_SIN_CUENTA_HABILITADA"
  | "CUENTA_SUSPENDIDA"
  /** 0242: su cargo ya tiene cobranzas o compensaciones: primero se deshacen. */
  | "CARGO_CON_COBRANZAS"
  | "CARGO_NO_ASENTADO"
  /** 0242: el cliente tiene tickets sin facturar y no se eligió si la factura los incluye o es deuda nueva. */
  | "FALTA_ELEGIR_TICKETS"
  /** 0242: un ticket elegido no está disponible (otra factura, anulado, de otro cliente o sucursal). */
  | "TICKET_NO_DISPONIBLE"
  | "FACTURA_MENOR_QUE_TICKETS"
  | "VINCULO_NO_ENCONTRADO"
  | "COMPROBANTE_QUEDARIA_SIN_COBROS";
