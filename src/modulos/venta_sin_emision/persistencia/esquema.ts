import type { Generated } from "kysely";

/**
 * Las tablas de «Comprobantes de venta cargados» que usa CVC-2b (migración 0154): los puntos de venta externos con su número inicial por tipo y los conceptos. Las horas, la
 * versión y el id los fija la base; el estado y el rastro de un punto solo cambian por sus casos de uso (privilegio por columna y disparador de transición).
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
};
