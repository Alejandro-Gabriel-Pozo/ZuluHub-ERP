import type { Generated } from "kysely";
import {
  COLUMNAS_DE_FAMILIAS,
  ERRORES_DE_FAMILIAS_POR_RESTRICCION,
  type TablasDeFamilias,
} from "./esquema-de-familias";

/**
 * Las dos tablas de la carta pública y del botón «Ocultar» (migración 0043, carta real §3.2 y §3.2b). Vive aparte para que `esquema.ts` no pase el tope de
 * líneas; el catálogo las suma a `CatalogoDb`, a las columnas que compara su prueba y al mapa de restricciones.
 */
/** Las de la carta y, por el tope de líneas de `esquema.ts`, las de las familias (0079 a 0081), que se muestran en ella. */
export type TablasDeCarta = TablasDeFamilias & {
  vidriera_publica: {
    /** El que manda la aplicación (idempotencia del alta y semilla de la dirección de cada producto). */
    id: string;
    empresa_id: string;
    sucursal_id: string;
    /** Lo genera un puerto de azar (≥ 128 bits); no cambia nunca (disparador). */
    codigo: string;
    nombre: string;
    rubro: string | null;
    lugar: string | null;
    /** La tercera línea de la portada; nulo = sin mensaje. */
    mensaje_de_portada: string | null;
    estado: Generated<string>;
    /** Identidad de la carta (0077). */
    modelo: Generated<string>;
    cara: string | null;
    color_propio: string | null;
    logo_proveedor: string | null;
    logo_cuenta: string | null;
    logo_id_publico: string | null;
    logo_version: string | null;
    logo_extension: string | null;
    /** 0123: el nombre elegido de la dirección y la marca de la empresa (la fija un disparador, nadie la escribe). */
    nombre_de_direccion: string | null;
    marca_id: string | null;
    /** 0124: la imagen de portada, por dirección externa (las cinco partes juntas o ninguna). */
    portada_proveedor: string | null;
    portada_cuenta: string | null;
    portada_id_publico: string | null;
    portada_version: string | null;
    portada_extension: string | null;
    /** 0125: los enlaces de las redes (WhatsApp, sólo el número). */
    red_instagram: string | null;
    red_whatsapp: string | null;
    red_ubicacion: string | null;
    red_facebook: string | null;
    creado_por: string | null;
    creado_en: Generated<Date>;
    actualizado_en: Generated<Date>;
    version: Generated<number>;
  };
  disponibilidad_de_producto: {
    empresa_id: string;
    producto_id: string;
    /** Nulo = toda la empresa. */
    sucursal_id: string | null;
    oculto: boolean;
    /** 0174: «hoy no ofrecemos esto»: solo la carta pública y el QR; independiente de `oculto`. El alta de la fila manda `oculto` (obligatorio) y deja ésta en `false`. */
    fuera_de_vidriera: Generated<boolean>;
    actualizado_por: string | null;
    /** Lo pone la aplicación (el reloj de la composición), no `now()` de la base. */
    actualizado_en: Date;
    /** La sube el disparador; no se escribe. */
    version: Generated<number>;
  };
  /** 0212: el interruptor «Sale en la carta» de una promoción (un combo) en un local, con la sección en que sale. */
  conjunto_en_la_vidriera: {
    empresa_id: string;
    sucursal_id: string;
    /** El combo. */
    producto_id: string;
    seccion_de_vidriera_id: string;
    sale: boolean;
    actualizado_por: string;
    /** Lo pone la aplicación (el reloj de la composición), no `now()` de la base. */
    actualizado_en: Date;
    /** La sube el disparador; no se escribe. */
    version: Generated<number>;
  };
};

export const COLUMNAS_DE_CARTA = {
  ...COLUMNAS_DE_FAMILIAS,
  vidriera_publica: [
    "id",
    "empresa_id",
    "sucursal_id",
    "codigo",
    "nombre",
    "rubro",
    "lugar",
    "mensaje_de_portada",
    "estado",
    "creado_por",
    "creado_en",
    "actualizado_en",
    "version",
    // 0077: las columnas se agregaron después, y el orden es el de la base.
    "modelo",
    "cara",
    "color_propio",
    "logo_proveedor",
    "logo_cuenta",
    "logo_id_publico",
    "logo_version",
    "logo_extension",
    // 0123 a 0125, en el orden de la base.
    "nombre_de_direccion",
    "marca_id",
    "portada_proveedor",
    "portada_cuenta",
    "portada_id_publico",
    "portada_version",
    "portada_extension",
    "red_instagram",
    "red_whatsapp",
    "red_ubicacion",
    "red_facebook",
  ],
  disponibilidad_de_producto: [
    "empresa_id",
    "producto_id",
    "sucursal_id",
    "oculto",
    "actualizado_por",
    "actualizado_en",
    "version",
    // 0174: la columna nueva va al final (un `ADD COLUMN` agrega al final de la tabla).
    "fuera_de_vidriera",
  ],
  conjunto_en_la_vidriera: [
    "empresa_id",
    "sucursal_id",
    "producto_id",
    "seccion_de_vidriera_id",
    "sale",
    "actualizado_por",
    "actualizado_en",
    "version",
  ],
} as const;

/**
 * Cada restricción de las dos tablas, y de lo que lanzan sus disparadores, con el error de negocio que le toca (`NO_TRADUCIDA` = nadie puede dispararla
 * por un camino de la aplicación, o no tiene error propio: sale como el error de persistencia tipado).
 */
export const ERRORES_DE_CARTA_POR_RESTRICCION: Readonly<Record<string, string>> = {
  ...ERRORES_DE_FAMILIAS_POR_RESTRICCION,
  // vidriera_publica
  vidriera_publica_pkey: "ID_REUTILIZADO",
  vidriera_publica_empresa_id_fkey: "NO_TRADUCIDA",
  vidriera_publica_creado_por_fkey: "NO_TRADUCIDA",
  vidriera_publica_id_empresa_uk: "NO_TRADUCIDA",
  vidriera_publica_sucursal_fkey: "SUCURSAL_NO_ENCONTRADA",
  vidriera_publica_sucursal_uk: "CARTA_DE_LA_SUCURSAL_YA_EXISTE",
  vidriera_publica_codigo_uk: "CODIGO_DE_CARTA_REPETIDO",
  vidriera_publica_codigo_ck: "CODIGO_DE_CARTA_INVALIDO",
  vidriera_publica_nombre_ck: "NOMBRE_DE_CARTA_INVALIDO",
  vidriera_publica_rubro_ck: "RUBRO_DE_CARTA_INVALIDO",
  vidriera_publica_lugar_ck: "LUGAR_DE_CARTA_INVALIDO",
  vidriera_publica_mensaje_ck: "MENSAJE_DE_PORTADA_INVALIDO",
  vidriera_publica_estado_ck: "NO_TRADUCIDA",
  vidriera_publica_modelo_ck: "MODELO_DE_CARTA_INVALIDO",
  vidriera_publica_cara_ck: "CARA_DE_CARTA_INVALIDA",
  vidriera_publica_color_ck: "COLOR_DE_CARTA_INVALIDO",
  vidriera_publica_logo_ck: "LOGO_DE_CARTA_INVALIDO",
  vidriera_publica_nombre_de_direccion_ck: "NOMBRE_DE_DIRECCION_INVALIDO",
  vidriera_publica_nombre_con_marca_ck: "NO_TRADUCIDA",
  vidriera_publica_marca_id_fkey: "NO_TRADUCIDA",
  vidriera_publica_nombre_de_direccion_uk: "NOMBRE_DE_DIRECCION_EN_USO",
  vidriera_publica_portada_ck: "PORTADA_DE_CARTA_INVALIDA",
  vidriera_publica_red_instagram_ck: "RED_DE_CARTA_INVALIDA",
  vidriera_publica_red_whatsapp_ck: "RED_DE_CARTA_INVALIDA",
  vidriera_publica_red_ubicacion_ck: "RED_DE_CARTA_INVALIDA",
  vidriera_publica_red_facebook_ck: "RED_DE_CARTA_INVALIDA",
  vidriera_publica_codigo_inmutable: "NO_TRADUCIDA",
  vidriera_publica_sucursal_inmutable: "NO_TRADUCIDA",
  vidriera_publica_identidad_inmutable: "NO_TRADUCIDA",
  // disponibilidad_de_producto
  disponibilidad_de_producto_empresa_id_fkey: "NO_TRADUCIDA",
  disponibilidad_de_producto_actualizado_por_fkey: "NO_TRADUCIDA",
  disponibilidad_producto_fkey: "PRODUCTO_NO_ENCONTRADO",
  disponibilidad_sucursal_fkey: "SUCURSAL_NO_ENCONTRADA",
  disponibilidad_de_la_empresa_uk: "NO_TRADUCIDA",
  disponibilidad_del_local_uk: "NO_TRADUCIDA",
  disponibilidad_identidad_inmutable: "NO_TRADUCIDA",
  // conjunto_en_la_vidriera
  conjunto_en_la_vidriera_empresa_id_fkey: "NO_TRADUCIDA",
  conjunto_en_la_vidriera_actualizado_por_fkey: "NO_TRADUCIDA",
  conjunto_en_la_vidriera_pkey: "NO_TRADUCIDA",
  conjunto_en_la_vidriera_producto_fkey: "PRODUCTO_NO_ENCONTRADO",
  conjunto_en_la_vidriera_sucursal_fkey: "SUCURSAL_NO_ENCONTRADA",
  conjunto_en_la_vidriera_seccion_fkey: "SECCION_NO_ENCONTRADA",
  conjunto_en_la_vidriera_solo_combos: "PRODUCTO_NO_ENCONTRADO",
  conjunto_en_la_vidriera_identidad_inmutable: "NO_TRADUCIDA",
};
