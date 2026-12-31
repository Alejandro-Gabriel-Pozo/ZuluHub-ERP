import type { Generated } from "kysely";

/**
 * La tabla `producto` (0025), con las columnas de su foto en la carta en línea (0179, DEC-CAT-044). En su propio archivo para que `esquema.ts` no pase el tope de líneas
 * (mismo motivo que separa `esquema-de-carta.ts`): solo cambia la ubicación, ninguna columna.
 */
export type TablasDeProducto = {
  producto: {
    id: string;
    empresa_id: string;
    nombre: string;
    nombre_clave: string;
    nombre_de_cocina: string | null;
    descripcion_en_vidriera: string | null;
    codigo: string | null;
    codigo_de_barras: string | null;
    foto_proveedor: string | null;
    foto_cuenta: string | null;
    foto_id_publico: string | null;
    foto_version: string | null;
    foto_extension: string | null;
    foto_visible: Generated<boolean>;
    tipo: string;
    clase_de_uso: string;
    unidad_base_id: string;
    dimension: string;
    unidad_de_venta_id: string;
    paso_minimo: Generated<string>;
    porciones_ofrecidas: Generated<number[]>;
    alicuota_iva: string | null;
    falta_completar: Generated<boolean>;
    /** Columna generada: no se escribe. */
    se_vende: Generated<boolean>;
    seccion_de_vidriera_id: string | null;
    activo: Generated<boolean>;
    version_de_opciones: Generated<number>;
    creado_por: string | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};

export const COLUMNAS_DE_PRODUCTO = {
  producto: [
    "id",
    "empresa_id",
    "nombre",
    "nombre_clave",
    "nombre_de_cocina",
    "descripcion_en_vidriera",
    "codigo",
    "codigo_de_barras",
    "tipo",
    "clase_de_uso",
    "unidad_base_id",
    "dimension",
    "unidad_de_venta_id",
    "paso_minimo",
    "alicuota_iva",
    "falta_completar",
    "se_vende",
    "seccion_de_vidriera_id",
    "activo",
    "version_de_opciones",
    "creado_por",
    "creado_en",
    "actualizado_en",
    "version",
    "porciones_ofrecidas",
    // 0179: las columnas de la foto de la carta en línea (DEC-CAT-044); la base las agrega al final.
    "foto_proveedor",
    "foto_cuenta",
    "foto_id_publico",
    "foto_version",
    "foto_extension",
    "foto_visible",
  ],
} as const;
