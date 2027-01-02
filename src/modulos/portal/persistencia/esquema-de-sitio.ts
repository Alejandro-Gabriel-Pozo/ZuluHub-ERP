import type { Generated } from "kysely";

/** La tabla del sitio de la empresa (migración 0481). La columna `titulo` es el encabezado. */
export type TablasDeSitio = {
  sitio_de_empresa: {
    /** Lo manda la aplicación: idempotencia del alta. */
    id: string;
    empresa_id: string;
    titulo: string;
    titulo_de_sucursales: string | null;
    texto: string | null;
    /** Nace en `false` (no se inserta). */
    publicado: Generated<boolean>;
    /** Nace en `false` (no se inserta). */
    mostrar_alojamiento: Generated<boolean>;
    creado_por: string;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
};

/** Restricción de la base → error de negocio (ADR-004). `NO_TRADUCIDA`: no se dispara por un camino de la aplicación. */
export const ERRORES_DE_SITIO_POR_RESTRICCION: Readonly<Record<string, string>> = {
  sitio_de_empresa_pkey: "ID_REUTILIZADO",
  sitio_de_empresa_empresa_uk: "VERSION_DESACTUALIZADA",
  sitio_de_empresa_empresa_fkey: "NO_TRADUCIDA",
  sitio_de_empresa_creado_por_fkey: "NO_TRADUCIDA",
  sitio_de_empresa_titulo_ck: "ENCABEZADO_DEL_SITIO_INVALIDO",
  sitio_de_empresa_titulo_de_sucursales_ck: "TITULO_DE_LAS_SUCURSALES_INVALIDO",
  sitio_de_empresa_texto_ck: "TEXTO_DEL_SITIO_INVALIDO",
  sitio_de_empresa_identidad_inmutable: "NO_TRADUCIDA",
};
