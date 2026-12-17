import {
  armarDestinoDeIcono,
  armarDestinoDeLogo,
  direccionCanonica,
  type DestinoValidado,
  type ErrorDeDestino,
  type PartesDeDireccion,
} from "../../activos/direccion-externa";
import type { FalloDeTraida, MemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { VidrieraPublica } from "../../../puertos/vidriera-publica";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { AlcanceDelHost } from "../puerta";

/**
 * El logo de la carta que se sirve desde la dirección de la propia carta (`/<código>/logo/<versión>.webp`, §5.7.5): la CSP no deja imágenes de otro sitio, así que
 * el servidor lo trae, lo valida y lo entrega desde acá. Una función con sus piezas a la vista (la carta pública, el traedor y la memoria), para ejercerla entera
 * sin red ni base. El orden importa y cada paso corta con `null` (la ruta responde 404 sin decir por qué: no hay oráculo):
 *  1. La carta se lee con la MISMA puerta que la página (`porCodigo`): código de esa marca, carta en línea, sucursal abierta, empresa que opera, plan que la deja servir y
 *     host que corresponde. Una carta que no se ve, tampoco entrega su logo.
 *  2. La versión pedida tiene que ser la guardada, ANTES de ir a ningún lado: un enlace viejo o inventado no cuesta una conexión saliente.
 *  3. La memoria decide si hay que salir a pedir; el traedor es el único que sale.
 * La cuenta del logo tiene que estar entre las que la EMPRESA DE LA CARTA declaró y tiene activas (0102, spec §5.7.2): `CUENTA_NO_DECLARADA` corta con `null` (el mismo 404, sin oráculo) y no
 * sale ningún pedido. Es la segunda línea: la carta ya anula el logo de una cuenta no declarada al armarse (`armarVidrieraPublicada`).
 */

/** El sufijo con que la carta nombra su logo servido. */
export const EXTENSION_DE_LOGO_SERVIDO = ".webp";

export type DependenciasDelLogoPublico = Readonly<{
  vidriera: Pick<VidrieraPublica, "porCodigo">;
  traedor: Pick<ImagenesExternas, "traerLogo">;
  memoria: MemoriaDeLogos;
}>;

/** La versión de «1700000000.webp», o `null` si el tramo no termina en `.webp`. */
export function versionDeLaRuta(tramo: string): string | null {
  return tramo.endsWith(EXTENSION_DE_LOGO_SERVIDO)
    ? tramo.slice(0, -EXTENSION_DE_LOGO_SERVIDO.length)
    : null;
}

/** La dirección del logo servido (relativa a la carta): la que arma la vista y la que atiende la ruta. */
export const rutaDelLogoServido = (rutaDeLaCarta: string, version: string): string =>
  `${rutaDeLaCarta}/logo/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

/** La dirección del ÍCONO servido (favicon cuadrado del mismo logo): `/<código>/icono/<versión>.webp`. */
export const rutaDelIconoServido = (rutaDeLaCarta: string, version: string): string =>
  `${rutaDeLaCarta}/icono/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

/**
 * La dirección del ícono que corresponde a una dirección de logo servido (`…/logo/<versión>.webp` → `…/icono/<versión>.webp`), la de la carta y la del portal; `null` si no tiene esa forma.
 * Una sola regla de cómo se nombran: la usan los metadatos de las páginas.
 */
export function rutaDelIconoDeLaRutaDelLogo(rutaDelLogo: string | null): string | null {
  if (rutaDelLogo === null) return null;
  const partes = /^(.*)\/logo\/([0-9]{1,12})\.webp$/.exec(rutaDelLogo);
  return partes === null ? null : rutaDelIconoServido(partes[1] ?? "", partes[2] ?? "");
}

type ArmarDestino = (
  partes: PartesDeDireccion,
  cuentas: readonly string[],
) => Resultado<DestinoValidado, ErrorDeDestino>;

async function imagenDeLaIdentidad(
  dependencias: DependenciasDelLogoPublico,
  host: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
  armar: ArmarDestino,
  clase: string,
): Promise<Uint8Array | null> {
  const version = versionDeLaRuta(tramoDeVersion);
  if (version === null) return null;
  const vidriera = await dependencias.vidriera.porCodigo(host, codigo);
  if (vidriera === null) return null;
  const logo = vidriera.identidad.logo;
  if (logo === null || logo.version !== version) return null;
  const destino = armar(logo, vidriera.cuentasDeImagen);
  if (!destino.ok) return null;
  // La carta, qué imagen y la dirección exacta del logo: un logo cambiado (otra versión, otra imagen) nunca hereda los bytes ni el fallo del anterior, y el ícono nunca confunde su memoria con la del logo.
  const clave = `${clase}${vidriera.codigo}|${direccionCanonica(logo)}`;
  return dependencias.memoria.obtener(clave, async () => {
    const traido = await dependencias.traedor.traerLogo(destino.valor);
    if (traido.ok) return ok(traido.valor);
    return err<FalloDeTraida>({ transitorio: traido.error === "OCUPADO" });
  });
}

export const logoPublicoDeLaCarta = (
  dependencias: DependenciasDelLogoPublico,
  host: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> =>
  imagenDeLaIdentidad(dependencias, host, codigo, tramoDeVersion, armarDestinoDeLogo, "");

/** El ícono cuadrado de la pestaña: el mismo recorrido y las mismas puertas que el logo, con su destino cuadrado. */
export const iconoPublicoDeLaCarta = (
  dependencias: DependenciasDelLogoPublico,
  host: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> =>
  imagenDeLaIdentidad(dependencias, host, codigo, tramoDeVersion, armarDestinoDeIcono, "icono|");
