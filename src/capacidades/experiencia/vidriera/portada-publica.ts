import { armarDestinoDeImagenDelPortal, direccionCanonica } from "../../activos/direccion-externa";
import type { FalloDeTraida, MemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { VidrieraPublica } from "../../../puertos/vidriera-publica";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { AlcanceDelHost } from "../puerta";
import { EXTENSION_DE_LOGO_SERVIDO, versionDeLaRuta } from "./logo-publico";

/**
 * La imagen de PORTADA de la carta (DEC-CAT-018) servida desde la dirección de la propia carta (`/<código>/portada/<versión>.webp`): la CSP no deja imágenes de otro sitio, así que el servidor la trae, la
 * valida y la entrega desde acá. Mismo recorrido y mismo orden que el logo (`logoPublicoDeLaCarta`) y que la imagen del portal; cada paso corta con `null` (la ruta responde un 404 neutro, sin decir por qué):
 *  1. La carta se lee con la MISMA puerta que la página (`porCodigo`): código de esa marca, carta en línea, sucursal abierta, empresa que opera, plan que la deja servir y host que corresponde.
 *  2. La versión pedida tiene que ser la guardada, ANTES de ir a ningún lado: un enlace viejo o inventado no cuesta una conexión saliente.
 *  3. La cuenta de la portada tiene que estar entre las que la EMPRESA DE LA CARTA declaró y tiene activas (0102, spec §5.7.2): si no, el mismo 404 y no sale ningún pedido.
 *  4. La memoria decide si hay que salir a pedir; el traedor de la imagen del portal (WebP sin metadatos, hasta 1600 px y 3 MB) es el único que sale.
 */

export type DependenciasDeLaPortadaPublica = Readonly<{
  vidriera: Pick<VidrieraPublica, "porCodigo">;
  traedor: Pick<ImagenesExternas, "traerImagenDelPortal">;
  memoria: MemoriaDeLogos;
}>;

/** La dirección de la portada servida (relativa a la carta): la que arma la vista y la que atiende la ruta. */
export const rutaDeLaPortadaServida = (rutaDeLaCarta: string, version: string): string =>
  `${rutaDeLaCarta}/portada/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

export async function portadaPublicaDeLaCarta(
  dependencias: DependenciasDeLaPortadaPublica,
  host: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  const version = versionDeLaRuta(tramoDeVersion);
  if (version === null) return null;
  const vidriera = await dependencias.vidriera.porCodigo(host, codigo);
  if (vidriera === null) return null;
  const portada = vidriera.identidad.portada;
  if (portada === null || portada.version !== version) return null;
  const destino = armarDestinoDeImagenDelPortal(portada, vidriera.cuentasDeImagen);
  if (!destino.ok) return null;
  // La carta y la dirección exacta de la portada: una portada cambiada (otra versión, otra imagen) nunca hereda los bytes ni el fallo de la anterior, y no se cruza con el logo.
  const clave = `${vidriera.codigo}|portada|${direccionCanonica(portada)}`;
  return dependencias.memoria.obtener(clave, async () => {
    const traido = await dependencias.traedor.traerImagenDelPortal(destino.valor);
    if (traido.ok) return ok(traido.valor);
    return err<FalloDeTraida>({ transitorio: traido.error === "OCUPADO" });
  });
}
