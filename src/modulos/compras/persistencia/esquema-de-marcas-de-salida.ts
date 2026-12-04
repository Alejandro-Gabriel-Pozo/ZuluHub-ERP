import type { ColumnType, Generated } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;

/**
 * Las tablas de la marca «Esa salida ya tiene factura» (0135; Compras GS-MARCA). Un test compara estas columnas con el catálogo de la base (`compras-persistencia.test.ts`).
 */
export type EsquemaDeMarcasDeSalida = {
  /** La marca de una salida de Caja contra un gasto, o su anulación (espejo): solo inserción; la clave y la huella la hacen idempotente. */
  salida_de_dinero_con_gasto: {
    empresa_id: string;
    id: Generated<string>;
    salida_id: SoloAlInsertar<string>;
    comprobante_id: SoloAlInsertar<string>;
    acto: SoloAlInsertar<"MARCA" | "ANULACION">;
    anula_a: SoloAlInsertar<string | null>;
    motivo: SoloAlInsertar<string>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    registrado_por: SoloAlInsertar<string>;
    registrado_en: DeLaBase<Date>;
  };
  /** La marca de cada salida (derivada): la escribe solo el disparador de la marca (`vigente` cae a falso al anularla); la aplicación no la escribe ni la actualiza. */
  salida_marcada: {
    empresa_id: string;
    salida_id: string;
    marca_id: string;
    vigente: boolean;
  };
};
