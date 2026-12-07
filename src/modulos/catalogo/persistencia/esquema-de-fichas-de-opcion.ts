import type { Generated } from "kysely";

/**
 * La ficha de una opción por empresa (migración 0126): el texto breve que el cliente lee de una opción («Rosa: tomate y crema»), escrito una vez y vinculado desde `opcion.ficha_id`.
 * Vive aparte para que `esquema.ts` no pase el tope de líneas; el catálogo la suma a `CatalogoDb`, a las columnas que compara su prueba y al mapa de restricciones.
 */
export type TablasDeFichasDeOpcion = {
  ficha_de_opcion: {
    /** El que manda la aplicación (idempotencia del alta); si no lo manda, lo genera la base. */
    id: Generated<string>;
    empresa_id: string;
    grupo_clave: string;
    nombre: string;
    nombre_clave: string;
    descripcion: string;
    activa: Generated<boolean>;
    creado_por: string | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};

export const COLUMNAS_DE_FICHAS_DE_OPCION = {
  ficha_de_opcion: [
    "id",
    "empresa_id",
    "grupo_clave",
    "nombre",
    "nombre_clave",
    "descripcion",
    "activa",
    "creado_por",
    "creado_en",
    "actualizado_en",
    "version",
  ],
} as const;

/** Cada restricción de la ficha y de lo que lanzan sus disparadores, con el error de negocio que le toca (`NO_TRADUCIDA` = nadie la dispara por un camino normal). */
export const ERRORES_DE_FICHAS_DE_OPCION_POR_RESTRICCION: Readonly<Record<string, string>> = {
  ficha_de_opcion_pkey: "ID_REUTILIZADO",
  ficha_de_opcion_empresa_id_fkey: "NO_TRADUCIDA",
  ficha_de_opcion_creado_por_fkey: "NO_TRADUCIDA",
  ficha_de_opcion_id_empresa_uk: "NO_TRADUCIDA",
  ficha_de_opcion_nombre_uk: "FICHA_DE_OPCION_DUPLICADA",
  ficha_de_opcion_grupo_clave_ck: "NOMBRE_DE_GRUPO_INVALIDO",
  ficha_de_opcion_nombre_ck: "NOMBRE_DE_OPCION_INVALIDO",
  ficha_de_opcion_nombre_clave_ck: "NOMBRE_DE_OPCION_INVALIDO",
  ficha_de_opcion_descripcion_ck: "DESCRIPCION_DE_OPCION_INVALIDA",
  ficha_de_opcion_identidad_inmutable: "NO_TRADUCIDA",
  opcion_ficha_fkey: "FICHA_DE_OPCION_NO_ENCONTRADA",
  opcion_ficha_no_coincide: "FICHA_NO_COINCIDE_CON_LA_OPCION",
  opcion_ficha_desactivada: "FICHA_DE_OPCION_DESACTIVADA",
};
