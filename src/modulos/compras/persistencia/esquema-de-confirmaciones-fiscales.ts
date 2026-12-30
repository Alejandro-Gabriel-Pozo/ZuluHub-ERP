import type { ColumnType } from "kysely";

/** La columna que pone la base: se lee y nunca se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;

/** Las confirmaciones de datos fiscales de un comprobante cargado sin ellos (0335): una por comprobante, solo se agregan. */
export type EsquemaDeConfirmacionesFiscales = {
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
};
