import type { ColumnType, Generated } from "kysely";
import type { EsquemaDeDiferencias } from "./esquema-de-diferencias";
import type { EsquemaDeGastos } from "./esquema-de-gastos";
import type { EsquemaDeMarcasDeSalida } from "./esquema-de-marcas-de-salida";
import type { EsquemaDePagosYDevoluciones } from "./esquema-de-pagos";
import type { EsquemaDeAdjuntos } from "./esquema-de-adjuntos";
import type { EsquemaDePedidos } from "./esquema-de-pedidos";
import type { EsquemaDePagosACuenta } from "./esquema-de-pagos-a-cuenta";
import type { EsquemaDeReintegros } from "./esquema-de-reintegros";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;
/** Los decimales (`numeric`) llegan y se escriben como TEXTO exacto (ADR-006); las fechas `date`, como texto `YYYY-MM-DD` (se leen con `::text`). */

/**
 * Las tablas de compras (0037) y las del catálogo que compras lee (producto, unidad). Un test compara estas columnas con el catálogo de la base
 * (`compras-persistencia.test.ts`). Los saldos de las líneas los escribe solo la base (disparador): la aplicación nunca los inserta ni los cambia.
 */
export type ComprasDb = {
  producto: {
    id: string;
    empresa_id: string;
    nombre: string;
    clase_de_uso: string;
    unidad_base_id: string;
    dimension: string;
    activo: boolean;
    alicuota_iva: string | null;
  };
  configuracion_de_compras: {
    empresa_id: string;
    nivel: Generated<string>;
    version: Generated<number>;
  };
  ficha_de_compra_del_proveedor: {
    empresa_id: string;
    parte_id: string;
    letra_esperada: string | null;
    version: Generated<number>;
  };
  comprobante_de_la_ficha: {
    empresa_id: string;
    parte_id: string;
    tipo: string;
    activo: Generated<boolean>;
    version: Generated<number>;
  };
  punto_de_venta_de_la_ficha: {
    empresa_id: string;
    parte_id: string;
    numero: number;
    activo: Generated<boolean>;
    version: Generated<number>;
  };
  pedido_de_ficha: {
    id: Generated<string>;
    empresa_id: string;
    parte_id: string;
    objeto: string;
    valor: string;
    estado: Generated<string>;
    pedido_por: string;
    pedido_en: Generated<Date>;
    resuelto_por: string | null;
    resuelto_en: Date | null;
    version: Generated<number>;
  };
  oferta_de_proveedor: {
    id: Generated<string>;
    empresa_id: string;
    proveedor_id: string;
    producto_id: string;
    presentacion_id: string | null;
    precio_por_tipo: string;
    unidad_de_precio_id: string | null;
    ultimo_precio: string;
    ultimo_costo_por_unidad_de_stock: string;
    ultima_compra_id: string;
    ultima_compra_en: Date;
    /** `false` cuando se anuló la última compra que la formó y no queda otra vigente (0058): no se borra, la ficha no la muestra. */
    vigente: Generated<boolean>;
    version: Generated<number>;
  };
  recepcion: {
    id: Generated<string>;
    empresa_id: string;
    sucursal_id: string;
    proveedor_id: string;
    numero: DeLaBase<number>;
    nivel: string;
    es_atajo: boolean;
    remito_punto_de_venta: number | null;
    remito_numero: number | null;
    remito_fecha: string | null;
    hecho_en: Date;
    registrado_en: DeLaBase<Date>;
    fecha_negocio: DeLaBase<string>;
    estado: Generated<string>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    registrado_por: SoloAlInsertar<string>;
    anulada_por: string | null;
    anulada_en: Date | null;
    motivo_de_anulacion: string | null;
    /** Solo N3 y N4 (0063): quién confirmó la recepción pendiente; la hora la fija la base. */
    confirmada_por: string | null;
    confirmada_en: DeLaBase<Date | null>;
    version: Generated<number>;
  };
  inspeccion_de_linea_de_recepcion: {
    empresa_id: string;
    recepcion_id: string;
    linea: number;
    cantidad_segun_remito: string | null;
    condicion: string;
    observacion: string | null;
    temperatura_en_c: string | null;
    registrado_en: DeLaBase<Date>;
  };
  entrada_de_linea_de_recepcion: {
    empresa_id: string;
    recepcion_id: string;
    linea: number;
    deposito_id: string;
    movimiento_id: string;
    cantidad: string;
    registrado_en: DeLaBase<Date>;
  };
  linea_de_recepcion: {
    empresa_id: string;
    recepcion_id: string;
    numero: number;
    producto_id: string;
    presentacion_id: string | null;
    unidad_de_compra_id: string;
    cantidad_de_compra: string;
    de_peso_variable: boolean;
    peso_real: string | null;
    cantidad_en_stock: string;
    precio_por_tipo: string | null;
    unidad_de_precio_id: string | null;
    precio: string | null;
    importe: string | null;
    costo_por_unidad_de_stock: string | null;
    deposito_id: string | null;
    movimiento_id: string | null;
    registrado_en: DeLaBase<Date>;
  };
  saldo_de_linea_de_recepcion: {
    empresa_id: string;
    recepcion_id: string;
    numero: number;
    cantidad_recibida: DeLaBase<string>;
    cantidad_asignada: DeLaBase<string>;
  };
  comprobante_de_proveedor: {
    id: Generated<string>;
    empresa_id: string;
    proveedor_id: string;
    clase: string;
    /** N4 (0085): la factura que corrige una nota de crédito (solo la clase NOTA_DE_CREDITO la lleva). */
    comprobante_asociado_id: string | null;
    /** NOTAS-2 (0112): la factura anulada que esta factura reemplaza (solo una factura la lleva). */
    reemplaza_a_id: string | null;
    sucursal_de_carga_id: string | null; // 0147: la fija el servidor al cargar; inmutable
    tipo: string | null;
    punto_de_venta: number | null;
    numero: number | null;
    fecha_del_comprobante: string | null;
    fecha_de_vencimiento_de_pago: string | null;
    neto_gravado: string;
    no_gravado: string;
    exento: string;
    iva: string;
    tributos_total: string;
    credito_fiscal_computable: string;
    total_calculado: string;
    total_segun_factura: string;
    moneda: Generated<string>;
    proveedor_cuit: string | null;
    proveedor_razon_social: string;
    letra_no_esperada: Generated<boolean>;
    nivel: string;
    /** GS-1 (0129): `naturaleza` (`MERCADERIA` o `GASTO`) y `periodo` (primer día del mes de IVA; `null` = el mes de la fecha); el permiso de escribirlos es de 0130. */
    naturaleza: Generated<string>;
    periodo: string | null;
    /** 0235: con qué regla de centavos se reparte un gasto (DEC-COM-218); sin ella la base pone la anterior. */
    regla_de_reparto: Generated<number>;
    /** COM-03b (0137) y COM-02 (0142): la condición de IVA con que se calculó el crédito (solo un comprobante A), el motivo si difería de la del período y el motivo de una diferencia de total fuera del tope; nulas en el resto y en lo cargado antes. */
    condicion_de_iva_a_la_fecha: string | null;
    motivo_de_condicion_distinta: string | null;
    motivo_de_diferencia_de_total: string | null;
    motivo_de_iva_impreso: string | null;
    /** 0334: la anotación de una factura en dólares y el período del gasto para los informes. */
    moneda_original: Generated<string | null>;
    total_original: Generated<string | null>;
    cotizacion: Generated<string | null>;
    periodo_del_gasto: Generated<string | null>;
    /** 0333: cargada sin datos fiscales confirmados de la empresa. */
    datos_fiscales_sin_confirmar: Generated<boolean>;
    es_atajo: boolean;
    estado: Generated<string>;
    fecha_negocio: DeLaBase<string>;
    registrado_en: DeLaBase<Date>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    registrado_por: SoloAlInsertar<string>;
    anulado_por: string | null;
    anulado_en: Date | null;
    motivo_de_anulacion: string | null;
    version: Generated<number>;
  };
  linea_de_comprobante: {
    empresa_id: string;
    comprobante_id: string;
    numero: number;
    descripcion: string;
    unidad: string;
    cantidad_facturada: string;
    precio_neto: string;
    alicuota: string | null;
    neto_de_linea: string;
    iva_de_linea: string;
    recepcion_id: string | null;
    linea_de_recepcion: number | null;
    /** Solo la factura de N3 lo trae (0065); las de N1 y N2 quedan en `null`. */
    producto_id: string | null;
    /** GS-1 (0129): el rubro de gasto del renglón (con rubro no hay producto ni recepción). */
    concepto_id: string | null;
    registrado_en: DeLaBase<Date>;
  };
  importe_por_alicuota: {
    empresa_id: string;
    comprobante_id: string;
    alicuota: string;
    neto: string;
    iva: string;
    /** 0332: solo con IVA impreso. */
    iva_computable: Generated<string | null>;
    registrado_en: DeLaBase<Date>;
  };
  confirmacion_fiscal_de_comprobante: {
    empresa_id: string;
    comprobante_id: string;
    condicion_de_iva: string;
    credito_fiscal: string;
    /** Lo pone la base a partir de `confirmado_en`, en hora de Argentina (0335). */
    periodo: DeLaBase<string>;
    confirmado_por: string;
    confirmado_en: DeLaBase<Date>;
    clave_idempotencia: string;
    huella: string;
  };
  tributo_de_comprobante: {
    empresa_id: string;
    comprobante_id: string;
    numero: number;
    tipo: string;
    descripcion: string | null;
    base_imponible: string | null;
    alicuota: string | null;
    importe: string;
    registrado_en: DeLaBase<Date>;
  };
  saldo_de_linea_de_comprobante: {
    empresa_id: string;
    comprobante_id: string;
    numero: number;
    cantidad_facturada: DeLaBase<string>;
    cantidad_asignada: DeLaBase<string>;
  };
  conciliacion: {
    id: Generated<string>;
    empresa_id: string;
    acto: string;
    anula_a: string | null;
    comprobante_id: string;
    es_atajo: Generated<boolean>;
    nivel: string;
    clave_idempotencia: string;
    registrado_en: DeLaBase<Date>;
    registrado_por: string;
  };
  asignacion_de_conciliacion: {
    empresa_id: string;
    conciliacion_id: string;
    acto: string;
    numero: number;
    comprobante_id: string;
    linea_de_comprobante: number;
    recepcion_id: string;
    linea_de_recepcion: number;
    cantidad: string;
  };
  pago_de_comprobante: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: string;
    fecha_de_pago: string;
    medio: string;
    importe: string;
    moneda: Generated<string>;
    estado: Generated<string>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
    anulado_por: string | null;
    anulado_en: Date | null;
    motivo_de_anulacion: string | null;
    version: Generated<number>;
  };
  correccion_de_compra: {
    empresa_id: string;
    recepcion_id: string;
    linea: number;
    numero: number;
    precio_anterior: string | null;
    precio_nuevo: string | null;
    cantidad_anterior: string | null;
    cantidad_nueva: string | null;
    /** 0093: el «precio por» del precio nuevo; solo al completar una línea «Sin precio». */
    precio_por_tipo: string | null;
    unidad_de_precio_id: string | null;
    /** 0093: el peso real de antes y de después (peso variable). */
    peso_real_anterior: string | null;
    peso_real_nuevo: string | null;
    motivo: string;
    clave_idempotencia: string;
    huella: string;
    registrado_en: DeLaBase<Date>;
    registrado_por: string;
  };
  /** N4 (0066): la orden de compra al proveedor. El número, los momentos y el motivo de cierre los fija la base al cambiar de estado. */
  orden_de_compra: {
    id: Generated<string>;
    empresa_id: string;
    numero: DeLaBase<number | null>;
    proveedor_id: string;
    sucursal_destino_id: string | null;
    fecha_de_entrega_prevista: string | null;
    estado: Generated<string>;
    cierre_motivo: DeLaBase<string | null>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    creado_por: SoloAlInsertar<string>;
    creado_en: DeLaBase<Date>;
    pedida_por: string | null;
    pedida_en: DeLaBase<Date | null>;
    fecha_negocio: DeLaBase<string | null>;
    cerrada_por: string | null;
    cerrada_en: DeLaBase<Date | null>;
    anulada_por: string | null;
    anulada_en: DeLaBase<Date | null>;
    motivo_de_anulacion: string | null;
    version: Generated<number>;
  };
  linea_de_orden: {
    empresa_id: string;
    orden_id: string;
    numero: number;
    producto_id: SoloAlInsertar<string>;
    cantidad_pedida: string;
    precio_unitario: string | null;
    retirada: Generated<boolean>;
  };
  saldo_de_linea_de_orden: {
    empresa_id: string;
    orden_id: string;
    linea: number;
    cantidad_pedida: DeLaBase<string>;
    cantidad_recibida: DeLaBase<string>;
  };
  linea_de_recepcion_de_orden: {
    empresa_id: string;
    recepcion_id: string;
    linea: number;
    orden_id: string;
    linea_de_orden: number;
    confirmo_exceso: Generated<boolean>;
  };
  /** N4 (0067): las tolerancias de la empresa; `null` = no definida (no es cero). */
  tolerancia_de_compras: {
    empresa_id: string;
    tolerancia_de_cantidad: string | null;
    tolerancia_de_precio: string | null;
    tolerancia_de_importe: string | null;
    tolerancia_de_recepcion: string | null;
    version: Generated<number>;
  };
  /** Los umbrales vigentes al conciliar, copiados a la conciliación (solo inserción). */
  tolerancia_aplicada_de_conciliacion: {
    empresa_id: string;
    conciliacion_id: string;
    tolerancia_de_cantidad: string | null;
    tolerancia_de_precio: string | null;
    tolerancia_de_importe: string | null;
  };
} & EsquemaDePagosYDevoluciones &
  EsquemaDeDiferencias &
  EsquemaDeGastos &
  EsquemaDeMarcasDeSalida &
  EsquemaDePagosACuenta &
  EsquemaDeAdjuntos &
  EsquemaDePedidos &
  EsquemaDeReintegros;
