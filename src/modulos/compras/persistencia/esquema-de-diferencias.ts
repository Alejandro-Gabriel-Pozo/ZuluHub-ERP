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
};
