import type { AlcanceDelHost } from "../capacidades/experiencia/puerta";
import type { PartesDeDireccion } from "../capacidades/activos/direccion-externa";

/**
 * Puerto `PortalPublico` (portal de la vidriera, migraciones 0078 y 0083): la lectura PÚBLICA del portal por su código propio (el del QR de la empresa) DENTRO DE UNA MARCA.
 * Solo lectura y sin sesión. Devuelve `null` si el código no existe en esa marca o el portal no está disponible (empresa que no opera, o que bajó de plan o perdió el
 * módulo `vidriera` o la perilla `vidriera_por_qr`), sin distinguir los casos: la respuesta neutra no es un oráculo. Las imágenes llegan como PARTES de la dirección
 * externa (nunca la dirección pegada): quien las muestra arma la dirección con el proveedor de la lista cerrada.
 */
export type TarjetaPublicada = Readonly<{
  orden: number;
  /** El nombre propio de la tarjeta o, si no lo tiene, el de la carta de esa sucursal. */
  nombre: string;
  telefono: string | null;
  foto: PartesDeDireccion | null;
  /** La carta en línea a la que lleva: su código y su nombre de dirección; el enlace es su dirección pública (`rutaPublicaDeLaCarta`, DEC-CAT-052). */
  codigoDeCarta: string;
  nombreDeDireccionDeCarta: string | null;
  /** El color propio de la carta de esa sucursal (`#rrggbb`) y su logo (solo si su cuenta está declarada): la identidad de la sucursal en su tarjeta. */
  color: string | null;
  logo: PartesDeDireccion | null;
}>;

/** Porcentajes de la imagen con dos decimales, como texto decimal. */
export type ZonaPublicada = Readonly<{
  /** El nombre de la carta a la que lleva (para «Ver la carta de …»). */
  nombre: string;
  x: string;
  y: string;
  ancho: string;
  alto: string;
  codigoDeCarta: string;
  nombreDeDireccionDeCarta: string | null;
}>;

export type PortalPublicado = Readonly<{
  codigo: string;
  /** Las cuentas de imagen ACTIVAS de la empresa (spec §5.7.2): solo una imagen de una de estas cuentas se sirve. */
  cuentasDeImagen: readonly string[];
  variante: "A" | "B";
  lineaSuperior: string | null;
  titulo: string | null;
  colorEncabezado: string | null;
  colorPagina: string | null;
  colorDetras: string | null;
  logoVisible: boolean;
  imagen: PartesDeDireccion | null;
  /** El logo de la empresa para el encabezado: `null` si no tiene, si el portal lo oculta o si su cuenta no está declarada. */
  logo: PartesDeDireccion | null;
  tarjetas: readonly TarjetaPublicada[];
  zonas: readonly ZonaPublicada[];
}>;

export interface PortalPublico {
  porCodigo(host: AlcanceDelHost, codigo: string): Promise<PortalPublicado | null>;
  /**
   * El código del portal de la vidriera de UNA carta, para el enlace «← PORTAL» (`hrefDelPortal`). `null` si el código no es de una carta del host, la empresa no tiene
   * portal o el portal no se sirve (mismo plan y mismo estado que `porCodigo`): sin portal servible no hay flecha.
   */
  codigoDelPortalDeLaCarta(host: AlcanceDelHost, codigoDeCarta: string): Promise<string | null>;
  /**
   * El código del portal que muestra la RAÍZ del host (decisión del dueño, 01/12/2026: el portal manda sobre la lista de cartas): el único portal SERVIBLE del host (las empresas de su marca o,
   * si es un host de una empresa, el de ella). `null` si no hay ninguno o hay más de uno (ambiguo: 404 como siempre) y para cualquier cosa que no se sirve: mismo plan, misma empresa que opera y misma
   * puerta que `porCodigo`. Sin oráculo: no distingue entre «ninguno» y «varios».
   */
  codigoDeLaRaiz(host: AlcanceDelHost): Promise<string | null>;
}
