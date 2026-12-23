/**
 * Proveedores de imagen permitidos para las fotos por dirección externa (carta, §5.7.1): una lista
 * CERRADA, escrita en código. El host es un literal de acá: nunca sale de lo que pega el comerciante,
 * así que el servidor no puede ser llevado a pedir otro sitio. Sumar un proveedor es agregar una fila
 * (con sus pruebas) y enseñar a `leerDireccionPegada` su forma de ruta; ni la guarda de red ni el
 * traedor cambian.
 */

/**
 * El logo de la carta por dirección externa (§5.7.5): se pide ya recortado a este lado como máximo y con este
 * peso como tope. Una sola vez: el destino, el traedor y la validación de lo que vuelve lo leen de acá.
 */
export const LADO_MAXIMO_DE_LOGO_EXTERNO = 240;
export const PESO_MAXIMO_DE_LOGO_EXTERNO = 100_000;

/** El ícono de la pestaña (favicon) de la carta y del portal: cuadrado de este lado, con el logo entero y centrado (nunca recortado ni deformado). Una sola vez: la transformación y las pruebas la leen de acá. Cabe en el tope del logo. */
export const LADO_DEL_ICONO = 64;

/**
 * La imagen del portal (variante B) y las fotos de sus tarjetas por dirección externa: se piden ya achicadas a este lado como máximo (sin recorte) y con este peso como tope. 3 MB (decimales),
 * decisión del orquestador (DDD 54, SUPUESTO DEC-0482): el dominio del portal la re-exporta como su tope y el traedor la usa para cortar lo que llega. Una sola vez.
 */
export const PESO_MAXIMO_DE_IMAGEN_DEL_PORTAL = 3_000_000;
export const LADO_MAXIMO_DE_IMAGEN_DEL_PORTAL = 1600;

/** Los anchos que pedimos al proveedor (la transformación fija el recorte 4:3). */
export const VARIANTES_DE_FOTO = [480, 1200] as const;
export type VarianteDeFoto = (typeof VARIANTES_DE_FOTO)[number];

/**
 * El ancho que se pide al proveedor para la foto de una tarjeta (4:3, así que el alto es 3/4 de esto): la foto de la tarjeta de una sucursal del portal (E-3) y la foto de un producto de la
 * carta (DEC-CAT-044) piden la misma variante. Una sola vez: los dos módulos la reusan (ADR-014).
 */
export const ANCHO_DE_LA_FOTO_DE_TARJETA: VarianteDeFoto = 480;

export interface DefinicionDeProveedor {
  /** Host exacto, en minúsculas, sin puerto ni punto final. Lo único que se pide. */
  readonly host: string;
  /** Tipo de recurso de la ruta (`image`: nunca `video` ni `raw`). */
  readonly recurso: string;
  /** Tipo de entrega de la ruta (`upload`: nunca `fetch`, `private` ni `authenticated`). */
  readonly entrega: string;
  readonly largoMaximoDeCuenta: number;
  readonly largoMaximoDelId: number;
  /** Extensiones aceptadas al pegar, en minúsculas. */
  readonly extensiones: readonly string[];
  /** La transformación que pedimos nosotros; se descartan las que traía lo pegado. */
  readonly transformacion: (variante: VarianteDeFoto) => string;
  /** La que pedimos para el logo de la carta: sin recorte 4:3, nunca más grande que el lado máximo. */
  readonly transformacionDeLogo: string;
  /** La que pedimos para el logo del PDF de la factura (DEC-FIS-053): el mismo recorte que `transformacionDeLogo`, pero JPEG (pdfkit no embebe WebP) sobre fondo blanco explícito (el papel es blanco y el JPEG no tiene transparencia). */
  readonly transformacionDeLogoParaPdf: string;
  /** La que pedimos para el ícono de la pestaña: `c_pad` (contain) sobre fondo liso, cuadrado de `LADO_DEL_ICONO`: el logo ancho o alto entra entero, sin recorte ni deformación. */
  readonly transformacionDeIcono: string;
  /** La que pedimos para la imagen del portal: `c_limit` achica sin agrandar ni recortar, conserva la proporción (y las zonas, que son % de la imagen, siguen cayendo donde se marcaron). */
  readonly transformacionDeImagenDelPortal: string;
}

export const PROVEEDORES_DE_IMAGEN = {
  CLOUDINARY: {
    host: "res.cloudinary.com",
    recurso: "image",
    entrega: "upload",
    largoMaximoDeCuenta: 64,
    largoMaximoDelId: 200,
    extensiones: ["jpg", "jpeg", "png", "webp"],
    // `q_80` fijo y no `q_auto`: los bytes son estables y la huella sirve (§5.7.1).
    transformacion: (variante) => `c_fill,ar_4:3,w_${variante},f_webp,q_80`,
    // `c_limit` achica sin agrandar ni recortar: el logo conserva su proporción.
    transformacionDeLogo: `c_limit,w_${LADO_MAXIMO_DE_LOGO_EXTERNO},h_${LADO_MAXIMO_DE_LOGO_EXTERNO},f_webp,q_80`,
    transformacionDeLogoParaPdf: `c_limit,w_${LADO_MAXIMO_DE_LOGO_EXTERNO},h_${LADO_MAXIMO_DE_LOGO_EXTERNO},b_white,f_jpg,q_80`,
    transformacionDeIcono: `c_pad,w_${LADO_DEL_ICONO},h_${LADO_DEL_ICONO},b_white,f_webp,q_80`,
    transformacionDeImagenDelPortal: `c_limit,w_${LADO_MAXIMO_DE_IMAGEN_DEL_PORTAL},h_${LADO_MAXIMO_DE_IMAGEN_DEL_PORTAL},f_webp,q_80`,
  },
} as const satisfies Record<string, DefinicionDeProveedor>;

export type IdDeProveedor = keyof typeof PROVEEDORES_DE_IMAGEN;
