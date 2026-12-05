import type { ColumnType } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;
/** Una columna que la base genera si la aplicación no la manda. */
type ConDefecto<T> = ColumnType<T, T | undefined, never>;

/**
 * Las tablas del reintegro de un proveedor (0136; Compras CP-4a): de solo inserción (anular es una fila espejo). Un test compara estas columnas con el catálogo de la base (`compras-persistencia.test.ts`).
 */
export type EsquemaDeReintegros = {
  reintegro_de_proveedor: {
    id: ConDefecto<string>;
    empresa_id: string;
    proveedor_id: SoloAlInsertar<string>;
    fecha_de_cobro: SoloAlInsertar<string>;
    importe: SoloAlInsertar<string>;
    moneda: DeLaBase<string>;
    motivo: SoloAlInsertar<string | null>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    anula_a: SoloAlInsertar<string | null>;
    motivo_de_anulacion: SoloAlInsertar<string | null>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
  medio_de_reintegro: {
    empresa_id: string;
    reintegro_id: string;
    numero: number;
    medio: string;
    importe: string;
  };
};
