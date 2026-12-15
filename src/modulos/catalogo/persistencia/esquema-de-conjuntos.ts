import type { Generated } from "kysely";

/**
 * Las tablas del CONTENIDO de un combo (0181, E8): la versión, sus lugares, la lista de platos de un lugar y las opciones que la promoción predefine. Todas de solo
 * inserción. Viven aparte para que `esquema.ts` no pase el tope de líneas; el catálogo las suma a `CatalogoDb`, a las columnas que compara su prueba y al mapa de
 * restricciones. Los sellos de la línea de la cuenta (las otras tres tablas de 0181) son de ventas.
 */
export type TablasDeConjuntos = {
  version_de_conjunto: {
    id: Generated<string>;
    empresa_id: string;
    producto_id: string;
    numero: number;
    componentes: number;
    /** NOT NULL en la base; el tipo admite `null` para que la base, y no el código, rechace una versión sin persona. */
    creada_por: string | null;
    creada_en: Date;
    creado_en: Generated<Date>;
  };
  componente_de_conjunto: {
    empresa_id: string;
    version_id: string;
    posicion: number;
    tipo: string;
    cantidad: number;
    producto_id: string | null;
    variante_opcion_id: string | null;
    seccion_de_carta_id: string | null;
    candidatos: number;
    creado_en: Generated<Date>;
  };
  candidato_de_componente: {
    empresa_id: string;
    version_id: string;
    posicion: number;
    producto_id: string;
    orden: number;
    variante_opcion_id: string | null;
    opciones_predefinidas: number;
    /** 0189: cuántas medidas ofrece el plato para que elija el cliente (0 = la fija `variante_opcion_id` o no tiene). */
    medidas: Generated<number>;
    creado_en: Generated<Date>;
  };
  medida_de_candidato: {
    empresa_id: string;
    version_id: string;
    posicion: number;
    producto_id: string;
    variante_opcion_id: string;
    orden: number;
    creado_en: Generated<Date>;
    /** 0189: cuántas medidas ofrece el plato para que elija el cliente (0 = la fija `variante_opcion_id` o no tiene). Va después de `creado_en`: la migración la agrega al final. */
    medidas: Generated<number>;
  };
  medida_de_candidato: {
    empresa_id: string;
    version_id: string;
    posicion: number;
    producto_id: string;
    variante_opcion_id: string;
    orden: number;
    creado_en: Generated<Date>;
  };
  opcion_predefinida_de_candidato: {
    empresa_id: string;
    version_id: string;
    posicion: number;
    producto_id: string;
    grupo_id: string;
    opcion_id: string;
    creado_en: Generated<Date>;
  };
};

export const COLUMNAS_DE_CONJUNTOS = {
  version_de_conjunto: [
    "id",
    "empresa_id",
    "producto_id",
    "numero",
    "componentes",
    "creada_por",
    "creada_en",
    "creado_en",
  ],
  componente_de_conjunto: [
    "empresa_id",
    "version_id",
    "posicion",
    "tipo",
    "cantidad",
    "producto_id",
    "variante_opcion_id",
    "seccion_de_carta_id",
    "candidatos",
    "creado_en",
  ],
  candidato_de_componente: [
    "empresa_id",
    "version_id",
    "posicion",
    "producto_id",
    "orden",
    "variante_opcion_id",
    "opciones_predefinidas",
    "medidas",
    "creado_en",
  ],
  medida_de_candidato: [
    "empresa_id",
    "version_id",
    "posicion",
    "producto_id",
    "variante_opcion_id",
    "orden",
    "creado_en",
    "medidas",
  ],
  medida_de_candidato: [
    "empresa_id",
    "version_id",
    "posicion",
    "producto_id",
    "variante_opcion_id",
    "orden",
    "creado_en",
  ],
  opcion_predefinida_de_candidato: [
    "empresa_id",
    "version_id",
    "posicion",
    "producto_id",
    "grupo_id",
    "opcion_id",
    "creado_en",
  ],
} as const;

/**
 * Las restricciones del contenido (0181) y lo que significan para quien carga un combo. El caso de uso valida antes de escribir (`conjuntos.ts`), así que llegar acá es
 * una carrera (dos guardados a la vez: la numeración) o un defecto: lo que no tiene un error de negocio propio sale como `NO_TRADUCIDA` y no se disfraza.
 */
export const ERRORES_DE_CONJUNTOS_POR_RESTRICCION: Readonly<Record<string, string>> = {
  // version_de_conjunto
  version_de_conjunto_pkey: "ID_REUTILIZADO",
  version_de_conjunto_id_empresa_uk: "NO_TRADUCIDA",
  version_de_conjunto_id_producto_uk: "NO_TRADUCIDA",
  version_de_conjunto_numero_uk: "CONJUNTO_DESACTUALIZADO",
  version_de_conjunto_empresa_fkey: "NO_TRADUCIDA",
  version_de_conjunto_producto_fkey: "PRODUCTO_NO_ENCONTRADO",
  version_de_conjunto_creada_por_fkey: "NO_TRADUCIDA",
  version_de_conjunto_numero_ck: "NO_TRADUCIDA",
  version_de_conjunto_componentes_ck: "NO_TRADUCIDA",
  conjunto_version_persona_del_contexto: "NO_TRADUCIDA",
  conjunto_incoherente: "NO_TRADUCIDA",
  conjunto_version_fuera_de_orden: "CONJUNTO_DESACTUALIZADO",
  conjunto_version_incompleta: "NO_TRADUCIDA",
  // Los disparadores diferidos de C2 (cuentan como restricciones de cada tabla)
  conjunto_version_cuadra_version: "NO_TRADUCIDA",
  conjunto_version_cuadra_componente: "NO_TRADUCIDA",
  conjunto_version_cuadra_candidato: "NO_TRADUCIDA",
  conjunto_version_cuadra_opcion: "NO_TRADUCIDA",
  conjunto_version_cuadra_medida: "NO_TRADUCIDA",
  // componente_de_conjunto
  componente_de_conjunto_pkey: "NO_TRADUCIDA",
  componente_de_conjunto_destino_uk: "NO_TRADUCIDA",
  componente_empresa_fkey: "NO_TRADUCIDA",
  componente_version_fkey: "NO_TRADUCIDA",
  componente_producto_fkey: "NO_TRADUCIDA",
  componente_variante_fkey: "NO_TRADUCIDA",
  componente_seccion_fkey: "NO_TRADUCIDA",
  componente_posicion_ck: "NO_TRADUCIDA",
  componente_tipo_ck: "NO_TRADUCIDA",
  componente_cantidad_ck: "NO_TRADUCIDA",
  componente_candidatos_ck: "NO_TRADUCIDA",
  componente_forma_ck: "NO_TRADUCIDA",
  conjunto_dentro_de_conjunto: "NO_TRADUCIDA",
  componente_incoherente: "NO_TRADUCIDA",
  // candidato_de_componente
  candidato_de_componente_pkey: "NO_TRADUCIDA",
  candidato_destino_uk: "NO_TRADUCIDA",
  candidato_orden_uk: "NO_TRADUCIDA",
  candidato_empresa_fkey: "NO_TRADUCIDA",
  candidato_componente_fkey: "NO_TRADUCIDA",
  candidato_producto_fkey: "NO_TRADUCIDA",
  candidato_variante_fkey: "NO_TRADUCIDA",
  candidato_orden_ck: "NO_TRADUCIDA",
  candidato_opciones_ck: "NO_TRADUCIDA",
  candidato_incoherente: "NO_TRADUCIDA",
  candidato_medida_no_fijada: "NO_TRADUCIDA",
  candidato_medidas_ck: "NO_TRADUCIDA",
  candidato_medidas_sin_fija_ck: "NO_TRADUCIDA",
  // medida_de_candidato (0189)
  medida_de_candidato_pkey: "NO_TRADUCIDA",
  medida_de_candidato_orden_uk: "NO_TRADUCIDA",
  medida_de_candidato_empresa_fkey: "NO_TRADUCIDA",
  medida_de_candidato_candidato_fkey: "NO_TRADUCIDA",
  medida_de_candidato_opcion_fkey: "NO_TRADUCIDA",
  medida_de_candidato_orden_ck: "NO_TRADUCIDA",
  medida_de_candidato_incoherente: "NO_TRADUCIDA",
  // opcion_predefinida_de_candidato
  opcion_predefinida_pkey: "NO_TRADUCIDA",
  opcion_predefinida_empresa_fkey: "NO_TRADUCIDA",
  opcion_predefinida_candidato_fkey: "NO_TRADUCIDA",
  opcion_predefinida_opcion_fkey: "NO_TRADUCIDA",
  opcion_predefinida_incoherente: "NO_TRADUCIDA",
};
