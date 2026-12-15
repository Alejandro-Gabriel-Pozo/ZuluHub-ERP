import type { Generated } from "kysely";

/**
 * Las tablas de «Comprobantes de venta cargados» que usan CVC-2b y CVC-2c (migración 0154): los puntos de venta externos con su número inicial por tipo, los conceptos y el comprobante con
 * sus líneas y su importe por alícuota. Las horas, la versión, el id y la fecha de negocio los fija la base; el estado y el rastro solo cambian por los casos de uso (privilegio por columna y
 * disparadores de transición). Los importes son `numeric(18,2)`: la base los entrega como texto decimal, nunca como `number` (ADR-006).
 */
export type VentaSinEmisionDb = {
  punto_de_venta_externo: {
    id: Generated<string>;
    empresa_id: string;
    emisor_id: string;
    sucursal_id: string;
    numero: number;
    estado: Generated<"ACTIVO" | "INACTIVO">;
    clave_idempotencia: string;
    creado_por: string;
    creado_en: Generated<Date>;
    desactivado_por: string | null;
    desactivado_en: Date | null;
    reactivado_por: string | null;
    reactivado_en: Date | null;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  numero_inicial_de_punto_externo: {
    empresa_id: string;
    punto_id: string;
    tipo: string;
    numero: number;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  concepto_de_venta_cargada: {
    id: Generated<string>;
    empresa_id: string;
    nombre: string;
    nombre_clave: string;
    alicuota_por_defecto: string;
    activo: Generated<boolean>;
    clave_idempotencia: string;
    creado_por: string;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  comprobante_de_venta_cargado: {
    id: Generated<string>;
    empresa_id: string;
    punto_de_venta_externo_id: string;
    sucursal_id: string;
    clase: string;
    tipo: string;
    numero: number;
    fecha_del_comprobante: string;
    fecha_de_servicio_desde: string | null;
    fecha_de_servicio_hasta: string | null;
    fecha_de_vencimiento_de_pago: string | null;
    cliente_id: string | null;
    receptor_documento: string | null;
    receptor_nombre: string | null;
    factura_asociada_id: string | null;
    reemplaza_a: string | null;
    neto_gravado: string | null;
    no_gravado: string | null;
    exento: string | null;
    iva: string | null;
    total: string;
    moneda: Generated<string>;
    medio_de_pago_id: string | null;
    a_cuenta: Generated<boolean>;
    referencia: string | null;
    cae: string | null;
    cae_vencimiento: string | null;
    origen: Generated<"MANUAL" | "ARCA">;
    importacion_id: string | null;
    fila_de_importacion: number | null;
    estado: Generated<"PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO">;
    /** Solo lo importado de ARCA (migración 0166): vacío en lo cargado a mano. */
    otros_tributos: string | null;
    iva_calculado: string | null;
    diferencia_de_cierre: string | null;
    diferencia_de_iva: string | null;
    diferencia_con_arca: Generated<boolean>;
    reintegro: string | null;
    receptor_tipo_documento: number | null;
    fecha_negocio: Generated<string>;
    registrado_en: Generated<Date>;
    registrado_por: string;
    clave_idempotencia: string;
    huella: string;
    completado_por: string | null;
    completado_en: Date | null;
    anulado_por: string | null;
    anulado_en: Date | null;
    motivo_de_anulacion: string | null;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  linea_de_venta_cargada: {
    empresa_id: string;
    comprobante_id: string;
    numero: number;
    concepto_id: string;
    concepto_nombre: string;
    alicuota: string;
    neto: string;
    iva: string;
    registrado_en: Generated<Date>;
  };
  importe_por_alicuota_de_venta_cargada: {
    empresa_id: string;
    comprobante_id: string;
    alicuota: string;
    neto: string;
    iva: string;
    /** El IVA que calculó el sistema al importar (0166); vacío en lo cargado a mano. */
    iva_calculado: string | null;
    registrado_en: Generated<Date>;
  };
  importacion_de_comprobantes: {
    id: Generated<string>;
    empresa_id: string;
    sha256: string;
    cantidad_nuevas: number;
    cantidad_ya_cargadas: number;
    cantidad_con_problemas: number;
    estado: Generated<"VISTA_PREVIA" | "CONFIRMADA" | "DESCARTADA">;
    clave_de_confirmacion: string | null;
    subida_por: string;
    subida_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  /** Un lote = las filas de UN punto de venta de una importación (0166); solo inserción. */
  lote_de_importacion: {
    empresa_id: string;
    importacion_id: string;
    punto_de_venta_externo_id: string;
    sucursal_id: string;
    cantidad_nuevas: number;
    cantidad_ya_cargadas: number;
    confirmado_por: string;
    confirmado_en: Generated<Date>;
  };
  vinculo_de_cobro_de_venta_cargada: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    cobro_id: string;
    importe_cubierto: string;
    vigente: Generated<boolean>;
    vinculado_por: string;
    vinculado_en: Generated<Date>;
    desvinculado_por: string | null;
    desvinculado_en: Date | null;
    motivo_de_desvinculacion: string | null;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  /** Solo lectura (caja, 0027): para saber de qué ticket es un cobro. */
  cobro: {
    empresa_id: string;
    movimiento_id: string;
    origen_tipo: string;
    origen_id: string;
  };
  /** Solo lectura (caja, 0027): el medio de pago guardado en un comprobante cargado, para mostrar su tipo y su nombre. */
  medio_de_pago: {
    empresa_id: string;
    id: string;
    tipo: string;
    nombre: string | null;
  };
  /** Solo lectura (caja): para saber si un cobro fue anulado (otro movimiento lo nombra en `anula_a`). */
  movimiento_caja: {
    empresa_id: string;
    id: string;
    anula_a: string | null;
  };
  /** Solo lectura (ventas): la cobranza de un ticket, de la que sale su cobro. */
  cobranza_de_ticket: {
    empresa_id: string;
    id: string;
    ticket_id: string;
  };
};
