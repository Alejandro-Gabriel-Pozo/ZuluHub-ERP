import type { ColumnType } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;
/** Una columna que la base genera si la aplicación no la manda. */
type ConDefecto<T> = ColumnType<T, T | undefined, never>;

/**
 * Las tablas del pago a cuenta y las retenciones (0133; Compras CP-2a): todas de solo inserción (anular es una fila espejo; corregir los datos de un certificado es una versión nueva). Un test compara estas columnas con el
 * catálogo de la base (`compras-persistencia.test.ts`). `archivo_id` de la retención nace cerrado: la aplicación no tiene privilegio para escribirlo, así que acá no figura como escribible.
 */
export type EsquemaDePagosACuenta = {
  pago_a_proveedor: {
    id: ConDefecto<string>;
    empresa_id: string;
    proveedor_id: SoloAlInsertar<string>;
    tipo: SoloAlInsertar<string>;
    fecha_de_pago: SoloAlInsertar<string>;
    importe: SoloAlInsertar<string>;
    moneda: DeLaBase<string>;
    caja_id: SoloAlInsertar<string | null>;
    motivo_de_caja: SoloAlInsertar<string | null>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    anula_a: SoloAlInsertar<string | null>;
    motivo_de_anulacion: SoloAlInsertar<string | null>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
  medio_de_pago_a_proveedor: {
    empresa_id: string;
    pago_id: string;
    numero: number;
    medio: string;
    importe: string;
  };
  retencion_de_pago: {
    id: ConDefecto<string>;
    empresa_id: string;
    pago_id: SoloAlInsertar<string>;
    numero: SoloAlInsertar<number>;
    tipo: SoloAlInsertar<string>;
    descripcion: SoloAlInsertar<string | null>;
    importe: SoloAlInsertar<string>;
    moneda: DeLaBase<string>;
    numero_de_certificado: SoloAlInsertar<string | null>;
    fecha_del_certificado: SoloAlInsertar<string | null>;
    regimen_o_codigo: SoloAlInsertar<string | null>;
    base: SoloAlInsertar<string | null>;
    alicuota: SoloAlInsertar<string | null>;
    referencia: SoloAlInsertar<string | null>;
    archivo_id: DeLaBase<string | null>;
    anula_a: SoloAlInsertar<string | null>;
    motivo_de_anulacion: SoloAlInsertar<string | null>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
  dato_de_retencion: {
    empresa_id: string;
    retencion_id: SoloAlInsertar<string>;
    numero: SoloAlInsertar<number>;
    numero_de_certificado: SoloAlInsertar<string | null>;
    fecha_del_certificado: SoloAlInsertar<string | null>;
    regimen_o_codigo: SoloAlInsertar<string | null>;
    base: SoloAlInsertar<string | null>;
    alicuota: SoloAlInsertar<string | null>;
    referencia: SoloAlInsertar<string | null>;
    motivo: SoloAlInsertar<string | null>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
};
