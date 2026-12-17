import type { ColumnType } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;
/** Una columna que la base genera si la aplicación no la manda. */
type ConDefecto<T> = ColumnType<T, T | undefined, never>;

/**
 * Los adjuntos de Compras (0195): la subida pedida y el adjunto confirmado, ambos de solo inserción (anular un adjunto es una fila espejo; nada se borra). `tamano_*` es `bigint`: el driver lo entrega como
 * texto, y los repositorios lo pasan a número (el tope es 10 MB, entra de sobra).
 */
export type EsquemaDeAdjuntos = {
  subida_de_archivo: {
    id: ConDefecto<string>;
    empresa_id: string;
    comprobante_id: SoloAlInsertar<string | null>;
    pago_id: SoloAlInsertar<string | null>;
    nombre_original: SoloAlInsertar<string>;
    tipo_de_contenido: SoloAlInsertar<string>;
    tamano_declarado: SoloAlInsertar<string | number>;
    huella_sha256: SoloAlInsertar<string>;
    clave_pendiente: SoloAlInsertar<string>;
    clave_idempotencia: SoloAlInsertar<string>;
    creada_en: DeLaBase<Date>;
    creada_por: SoloAlInsertar<string>;
  };
  archivo_adjunto: {
    id: ConDefecto<string>;
    empresa_id: string;
    subida_id: SoloAlInsertar<string | null>;
    comprobante_id: SoloAlInsertar<string | null>;
    pago_id: SoloAlInsertar<string | null>;
    nombre_original: SoloAlInsertar<string>;
    tipo_de_contenido: SoloAlInsertar<string>;
    tamano_en_bytes: SoloAlInsertar<string | number>;
    huella_sha256: SoloAlInsertar<string>;
    clave_del_objeto: SoloAlInsertar<string>;
    anula_a: SoloAlInsertar<string | null>;
    motivo_de_anulacion: SoloAlInsertar<string | null>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
};
