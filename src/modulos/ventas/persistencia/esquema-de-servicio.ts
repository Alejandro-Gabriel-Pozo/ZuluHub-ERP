import type { Generated } from "kysely";

/** La tabla del servicio de la sucursal (0119, SAL-SRV), aparte de `esquema.ts` por el tope de líneas. Un test compara estas columnas con el catálogo de la base (`ventas-persistencia.test.ts`). */
export type ServicioDb = {
  /** 0119: el servicio de una sucursal (abrir y cerrar el servicio del salón). Solo cambian `estado` y las marcas de cierre. */
  servicio_de_sucursal: {
    id: string;
    empresa_id: string;
    sucursal_id: string;
    /** `date`: se LEE siempre como texto (`::text`). */
    fecha_negocio: string;
    numero: number;
    estado: Generated<string>;
    abierto_en: Date;
    abierto_por: string;
    cerrado_en: Date | null;
    cerrado_por: string | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};

export const COLUMNAS_DE_SERVICIO = {
  servicio_de_sucursal: [
    "id",
    "empresa_id",
    "sucursal_id",
    "fecha_negocio",
    "numero",
    "estado",
    "abierto_en",
    "abierto_por",
    "cerrado_en",
    "cerrado_por",
    "creado_en",
    "actualizado_en",
    "version",
  ],
} as const;
