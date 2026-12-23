import type { ColumnType, Generated } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;

/**
 * Las tablas de los gastos (0129; Compras GS-1 y GS-2): los rubros de gasto y la imputación de un comprobante por sucursal. Un test compara estas columnas con el catálogo de la base (`compras-persistencia.test.ts`).
 * La naturaleza, el período y el rubro del renglón están en las tablas de siempre (`comprobante_de_proveedor` y `linea_de_comprobante`). Su propio archivo para que `esquema.ts` no pase el tope de líneas.
 */
export type EsquemaDeGastos = {
  /** Los rubros de gasto (0129): la aplicación escribe el alta y desactiva; la base fija las fechas y la versión. */
  rubro_de_gasto: {
    id: string;
    empresa_id: string;
    nombre: SoloAlInsertar<string>;
    nombre_clave: SoloAlInsertar<string>;
    codigo_contable: SoloAlInsertar<string | null>;
    activo: Generated<boolean>;
    creado_por: SoloAlInsertar<string>;
    creado_en: DeLaBase<Date>;
    actualizado_en: DeLaBase<Date>;
    version: Generated<number>;
  };
  /** GS-1 (0129): la imputación de un gasto por sucursal (`sucursal_id` nulo = «sin sucursal»); solo inserción, los porcentajes suman 100,00 (la base lo exige al confirmar). */
  imputacion_de_comprobante: {
    empresa_id: string;
    comprobante_id: string;
    numero: number;
    sucursal_id: string | null;
    porcentaje: string;
    registrado_en: DeLaBase<Date>;
  };
  /** GS-3 (0132): un ajuste de imputación de un gasto (solo inserción; numerado 1, 2, 3…; la clave y la huella lo hacen idempotente). */
  ajuste_de_imputacion: {
    empresa_id: string;
    comprobante_id: string;
    numero: number;
    motivo: SoloAlInsertar<string>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
    /** 0235: con qué regla de centavos se reparte (DEC-COM-218). */
    regla_de_reparto: SoloAlInsertar<number>;
  };
  /** GS-3 (0132): las filas de imputación de un ajuste (`sucursal_id` nulo = «sin sucursal»); suman 100,00 (la base lo exige al confirmar). */
  imputacion_de_ajuste: {
    empresa_id: string;
    comprobante_id: string;
    ajuste_numero: number;
    numero: number;
    sucursal_id: string | null;
    porcentaje: string;
  };
};
