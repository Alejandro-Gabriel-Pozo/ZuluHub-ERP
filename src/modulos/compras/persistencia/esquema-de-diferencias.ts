import type { ColumnType, Generated } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;

/**
 * Las diferencias de la conciliación de tres vías (0067) con lo que les sumó 0146 (estado «esperando documento», quién y cuándo pidió el documento y la base de comparación). Un test compara estas
 * columnas con el catálogo de la base (`compras-persistencia.test.ts`).
 */
export type EsquemaDeDiferencias = {
  diferencia_de_compra: {
    id: Generated<string>;
    empresa_id: string;
    conciliacion_id: SoloAlInsertar<string>;
    tipo: SoloAlInsertar<string>;
    comprobante_id: SoloAlInsertar<string>;
    linea_de_comprobante: SoloAlInsertar<number | null>;
    recepcion_id: SoloAlInsertar<string | null>;
    linea_de_recepcion: SoloAlInsertar<number | null>;
    cantidad_de_diferencia: SoloAlInsertar<string | null>;
    importe_de_diferencia: SoloAlInsertar<string | null>;
    precio_facturado: SoloAlInsertar<string | null>;
    precio_de_referencia: SoloAlInsertar<string | null>;
    origen_del_precio_de_referencia: SoloAlInsertar<string | null>;
    dentro_de_tolerancia: SoloAlInsertar<boolean>;
    tolerancia_de_cantidad: SoloAlInsertar<string | null>;
    tolerancia_de_precio: SoloAlInsertar<string | null>;
    tolerancia_de_importe: SoloAlInsertar<string | null>;
    estado: Generated<string>;
    resolucion: string | null;
    motivo: string | null;
    resuelta_por: string | null;
    resuelta_en: DeLaBase<Date | null>;
    /** Quién pidió el documento y cuándo (la base fija el momento); solo mientras espera un documento o después de resuelta por uno. */
    pedida_por: string | null;
    pedida_en: DeLaBase<Date | null>;
    /** `NETO` o `TOTAL`: con qué se compara cada documento; la fija la base al crear la diferencia, desde la factura de origen. */
    base_de_comparacion: DeLaBase<string>;
    registrado_en: DeLaBase<Date>;
    version: Generated<number>;
  };
  /** Un vínculo de una diferencia con UN documento (0146): se deshace marcándolo, nunca se borra. La base valida todo lo que no es la forma y lleva la cuenta de lo cubierto. */
  vinculo_de_diferencia: {
    id: Generated<string>;
    empresa_id: string;
    diferencia_id: SoloAlInsertar<string>;
    comprobante_id: SoloAlInsertar<string | null>;
    devolucion_id: SoloAlInsertar<string | null>;
    linea_de_devolucion: SoloAlInsertar<number | null>;
    /** Centavos enteros de pesos (`bigint`: llega como texto). */
    importe_cubierto: SoloAlInsertar<string>;
    cantidad_cubierta: SoloAlInsertar<string | null>;
    vinculado_por: SoloAlInsertar<string>;
    vinculado_en: DeLaBase<Date>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    deshecho_en: DeLaBase<Date | null>;
    deshecho_por: DeLaBase<string | null>;
    motivo_de_deshecho: DeLaBase<string | null>;
    actualizado_en: DeLaBase<Date>;
    version: Generated<number>;
  };
  /** Lo que cada documento (o línea de devolución) puede cubrir y lo que ya cubrió (0146). Entra con su capacidad (la base la recalcula) y solo cambia lo cubierto, que suman los vínculos. */
  cobertura_de_documento: {
    id: Generated<string>;
    empresa_id: string;
    comprobante_id: SoloAlInsertar<string | null>;
    devolucion_id: SoloAlInsertar<string | null>;
    linea_de_devolucion: SoloAlInsertar<number | null>;
    base_de_comparacion: SoloAlInsertar<string | null>;
    capacidad_en_centavos: SoloAlInsertar<string | null>;
    cubierto_en_centavos: ColumnType<string | null, string | null, string | null>;
    capacidad_de_cantidad: SoloAlInsertar<string | null>;
    cubierta_de_cantidad: ColumnType<string | null, string | null, string | null>;
    creado_en: DeLaBase<Date>;
    actualizado_en: DeLaBase<Date>;
    version: Generated<number>;
  };
};
