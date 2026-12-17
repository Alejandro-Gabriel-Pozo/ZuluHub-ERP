import {
  armarDestino,
  armarDestinoDeIcono,
  armarDestinoDeImagenDelPortal,
  armarDestinoDeLogo,
  direccionCanonica,
  type DestinoValidado,
  type PartesDeDireccion,
} from "../../activos/direccion-externa";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../../activos/proveedores-de-imagen";
import type { FalloDeTraida, MemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { PortalPublicado, PortalPublico } from "../../../puertos/portal-publico";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { AlcanceDelHost } from "../puerta";
import { EXTENSION_DE_LOGO_SERVIDO, versionDeLaRuta } from "../vidriera/logo-publico";
import { tarjetasEnOrden } from "./vista-del-portal";

/**
 * La imagen del portal y las fotos de sus tarjetas servidas desde la dirección del propio portal (`/portal/<código>/imagen/<versión>.webp` y `/portal/<código>/foto/<lugar>/<versión>.webp`): la CSP no deja
 * imágenes de otro sitio, así que el servidor las trae, las valida y las entrega desde acá. Mismo recorrido que el logo de la carta (`logoPublicoDeLaCarta`), con las mismas puertas y el mismo orden; cada
 * paso corta con `null` (la ruta responde un 404 neutro, sin decir por qué: no hay oráculo):
 *  1. El portal se lee con la MISMA puerta que la página (`porCodigo`): código de esa marca, empresa que opera, plan que lo deja servir y host que corresponde. Un portal que no se ve no entrega imágenes.
 *  2. La imagen sale del portal LEÍDO (nunca de lo que traiga el pedido), y solo la de la variante B; la foto, la de la tarjeta que ocupa ese lugar. La versión pedida tiene que ser la guardada, ANTES de ir
 *     a ningún lado: un enlace viejo o inventado no cuesta una conexión saliente.
 *  3. La cuenta de la imagen tiene que estar entre las que la EMPRESA DEL PORTAL declaró y tiene activas (0102 y 0118, spec §5.7.2): si no, el mismo 404 y no sale ningún pedido.
 *  4. La memoria decide si hay que salir a pedir; el traedor es el único que sale.
 */

/** Qué imagen del portal se pide: la de la variante B o la foto de la tarjeta que ocupa ese lugar del listado. */
export type ImagenDelPortalPedida =
  | Readonly<{ tipo: "IMAGEN" }>
  | Readonly<{ tipo: "FOTO"; indice: number }>
  | Readonly<{ tipo: "LOGO" }>
  | Readonly<{ tipo: "ICONO" }>;

export type DependenciasDeLaImagenDelPortal = Readonly<{
  portal: Pick<PortalPublico, "porCodigo">;
  traedor: Pick<ImagenesExternas, "traerImagenDelPortal" | "traerLogo">;
  memoria: MemoriaDeLogos;
}>;

/** La dirección de la imagen servida (relativa al host de carta): la que arma la página y la que atiende la ruta. */
export const rutaDeLaImagenDelPortal = (codigo: string, version: string): string =>
  `/portal/${encodeURIComponent(codigo)}/imagen/${version}${EXTENSION_DE_LOGO_SERVIDO}`;
export const rutaDelLogoDelPortal = (codigo: string, version: string): string =>
  `/portal/${encodeURIComponent(codigo)}/logo/${version}${EXTENSION_DE_LOGO_SERVIDO}`;
export const rutaDeLaFotoDelPortal = (codigo: string, indice: number, version: string): string =>
  `/portal/${encodeURIComponent(codigo)}/foto/${String(indice)}/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

const entero = /^(0|[1-9]\d{0,3})$/;
/** El lugar de la foto en la dirección: un entero chico sin signo ni ceros de más; `null` si no lo es. */
export const indiceDeLaRuta = (tramo: string): number | null =>
  entero.test(tramo) ? Number(tramo) : null;

function partesDe(
  portal: PortalPublicado,
  pedida: ImagenDelPortalPedida,
): PartesDeDireccion | null {
  if (pedida.tipo === "LOGO" || pedida.tipo === "ICONO") return portal.logo;
  if (pedida.tipo === "IMAGEN") return portal.variante === "B" ? portal.imagen : null;
  return tarjetasEnOrden(portal)[pedida.indice]?.foto ?? null;
}

function destinoDe(
  partes: PartesDeDireccion,
  pedida: ImagenDelPortalPedida,
  cuentas: readonly string[],
): DestinoValidado | null {
  const destino =
    pedida.tipo === "LOGO"
      ? armarDestinoDeLogo(partes, cuentas)
      : pedida.tipo === "ICONO"
        ? armarDestinoDeIcono(partes, cuentas)
        : pedida.tipo === "IMAGEN"
          ? armarDestinoDeImagenDelPortal(partes, cuentas)
          : armarDestino(partes, ANCHO_DE_LA_FOTO_DE_TARJETA, cuentas);
  return destino.ok ? destino.valor : null;
}

export async function imagenPublicaDelPortal(
  dependencias: DependenciasDeLaImagenDelPortal,
  host: AlcanceDelHost,
  codigo: string,
  pedida: ImagenDelPortalPedida,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  const version = versionDeLaRuta(tramoDeVersion);
  if (version === null) return null;
  const portal = await dependencias.portal.porCodigo(host, codigo);
  if (portal === null) return null;
  const partes = partesDe(portal, pedida);
  if (partes === null || partes.version !== version) return null;
  const destino = destinoDe(partes, pedida, portal.cuentasDeImagen);
  if (destino === null) return null;
  // El portal, qué imagen y su dirección exacta: una imagen cambiada (otra versión, otra dirección) nunca hereda los bytes ni el fallo de la anterior.
  const clave = `portal|${portal.codigo}|${pedida.tipo === "LOGO" ? "logo" : pedida.tipo === "ICONO" ? "icono" : pedida.tipo === "IMAGEN" ? "imagen" : `foto-${String(pedida.indice)}`}|${direccionCanonica(partes)}`;
  return dependencias.memoria.obtener(clave, async () => {
    // El logo se pide con el traedor del logo (240 de lado, 100 kB): es el mismo recorrido, con su propio perfil.
    const traido =
      pedida.tipo === "LOGO" || pedida.tipo === "ICONO"
        ? await dependencias.traedor.traerLogo(destino)
        : await dependencias.traedor.traerImagenDelPortal(destino);
    if (traido.ok) return ok(traido.valor);
    return err<FalloDeTraida>({ transitorio: traido.error === "OCUPADO" });
  });
}
