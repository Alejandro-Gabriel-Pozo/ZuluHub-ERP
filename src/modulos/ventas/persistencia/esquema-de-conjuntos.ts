import type { Generated } from "kysely";

/**
 * Los sellos de la línea de un combo (0181, E8 §3.1): qué versión del combo se vendió, cada unidad con lo que el catálogo decía al venderla y las opciones de
 * cada unidad. De solo inserción (la base lo exige) y aparte de `esquema.ts` por el tope de líneas. Un test compara estas columnas con el catálogo de la base
 * (`ventas-persistencia.test.ts`). Los decimales llegan como TEXTO (`numeric`): nunca pasan por `number` (ADR-006).
 */
export type ConjuntosDeVentaDb = {
  linea_cuenta_conjunto: {
    empresa_id: string;
    linea_id: string;
    producto_id: string;
    version_id: string;
    creado_en: Generated<Date>;
  };
  linea_cuenta_componente: {
    empresa_id: string;
    linea_id: string;
    version_id: string;
    posicion: number;
    unidad: number;
    producto_id: string;
    descripcion: string;
    nombre_de_cocina: string | null;
    variante_opcion_id: string | null;
    variante_version_de_opcion_id: string | null;
    variante_nombre: string | null;
    precio_id: string | null;
    precio_de_lista: string;
    moneda: Generated<string>;
    alicuota: string;
    opciones: number;
    creado_en: Generated<Date>;
  };
  componente_de_linea_opcion: {
    empresa_id: string;
    linea_id: string;
    posicion: number;
    unidad: number;
    orden: number;
    opcion_id: string;
    version_de_opcion_id: string;
    grupo_id: string;
    nombre_de_grupo: string;
    nombre: string;
    clase: string;
    creado_en: Generated<Date>;
  };
};

export const COLUMNAS_DE_CONJUNTOS_DE_VENTA = {
  linea_cuenta_conjunto: ["empresa_id", "linea_id", "producto_id", "version_id", "creado_en"],
  linea_cuenta_componente: [
    "empresa_id",
    "linea_id",
    "version_id",
    "posicion",
    "unidad",
    "producto_id",
    "descripcion",
    "nombre_de_cocina",
    "variante_opcion_id",
    "variante_version_de_opcion_id",
    "variante_nombre",
    "precio_id",
    "precio_de_lista",
    "moneda",
    "alicuota",
    "opciones",
    "creado_en",
  ],
  componente_de_linea_opcion: [
    "empresa_id",
    "linea_id",
    "posicion",
    "unidad",
    "orden",
    "opcion_id",
    "version_de_opcion_id",
    "grupo_id",
    "nombre_de_grupo",
    "nombre",
    "clase",
    "creado_en",
  ],
} as const;

/**
 * Las restricciones de los sellos (0181). `agregarLineaDeConjunto` sella lo que cotizó el catálogo en la misma transacción, así que una de estas solo salta por un
 * defecto del código (`INVARIANTE_DE_VENTAS` para los cuadres de la línea; `NO_TRADUCIDA` para lo demás): nunca es un error de quien vende. Las claves primarias
 * repetidas no llegan (la repetición se resuelve antes, por el `lineaId`).
 */
export const ERRORES_DE_CONJUNTOS_DE_VENTA: Readonly<Record<string, string>> = {
  linea_cuenta_conjunto_pkey: "NO_TRADUCIDA",
  linea_cuenta_conjunto_destino_uk: "NO_TRADUCIDA",
  linea_conjunto_empresa_fkey: "NO_TRADUCIDA",
  linea_conjunto_linea_fkey: "NO_TRADUCIDA",
  linea_conjunto_version_fkey: "NO_TRADUCIDA",
  linea_cuenta_componente_pkey: "NO_TRADUCIDA",
  linea_componente_destino_uk: "NO_TRADUCIDA",
  linea_componente_empresa_fkey: "NO_TRADUCIDA",
  linea_componente_conjunto_fkey: "NO_TRADUCIDA",
  linea_componente_componente_fkey: "NO_TRADUCIDA",
  linea_componente_producto_fkey: "NO_TRADUCIDA",
  linea_componente_variante_fkey: "NO_TRADUCIDA",
  linea_componente_variante_version_fkey: "NO_TRADUCIDA",
  linea_componente_unidad_ck: "NO_TRADUCIDA",
  linea_componente_descripcion_ck: "NO_TRADUCIDA",
  linea_componente_nombre_de_cocina_ck: "NO_TRADUCIDA",
  linea_componente_variante_nombre_ck: "NO_TRADUCIDA",
  linea_componente_variante_completa_ck: "NO_TRADUCIDA",
  linea_componente_precio_ck: "NO_TRADUCIDA",
  linea_componente_sin_precio_ck: "NO_TRADUCIDA",
  linea_componente_moneda_ck: "NO_TRADUCIDA",
  linea_componente_alicuota_ck: "NO_TRADUCIDA",
  linea_componente_opciones_ck: "NO_TRADUCIDA",
  componente_de_linea_opcion_pkey: "NO_TRADUCIDA",
  componente_de_linea_opcion_uk: "NO_TRADUCIDA",
  componente_opcion_empresa_fkey: "NO_TRADUCIDA",
  componente_opcion_componente_fkey: "NO_TRADUCIDA",
  componente_opcion_version_fkey: "NO_TRADUCIDA",
  componente_opcion_orden_ck: "NO_TRADUCIDA",
  componente_opcion_grupo_ck: "NO_TRADUCIDA",
  componente_opcion_nombre_ck: "NO_TRADUCIDA",
  componente_opcion_clase_ck: "NO_TRADUCIDA",
  // Los disparadores de los sellos (C5 a C7) y sus disparadores diferidos: la red de seguridad saltó, un defecto del código.
  linea_de_conjunto_incoherente: "INVARIANTE_DE_VENTAS",
  linea_de_conjunto_incompleta: "INVARIANTE_DE_VENTAS",
  linea_de_conjunto_copia_distinta: "INVARIANTE_DE_VENTAS",
  linea_de_conjunto_cuadra_conjunto: "NO_TRADUCIDA",
  linea_de_conjunto_cuadra_componente: "NO_TRADUCIDA",
  linea_de_conjunto_cuadra_opcion: "NO_TRADUCIDA",
};
