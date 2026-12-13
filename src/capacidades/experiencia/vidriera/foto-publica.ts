import { armarDestino, direccionCanonica } from "../../activos/direccion-externa";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../../activos/proveedores-de-imagen";
import type { FalloDeTraida, MemoriaDeLogos } from "../../activos/memoria-de-logos";
import type { ImagenesExternas } from "../../../puertos/imagenes-externas";
import type { VidrieraPublica } from "../../../puertos/vidriera-publica";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { AlcanceDelHost } from "../puerta";
import { resolverProductoPorSegmento } from "./direccion";
import { EXTENSION_DE_LOGO_SERVIDO, versionDeLaRuta } from "./logo-publico";

/**
 * La foto de un producto servida desde la dirección de la propia carta (`/<código>/foto/<segmento>/<versión>.webp`, DEC-CAT-044): la CSP no deja imágenes de otro sitio, así que el
 * servidor la trae, la valida y la entrega desde acá. Mismo recorrido y mismo orden que el logo de la carta (`logoPublicoDeLaCarta`) y que la foto de una tarjeta del portal
 * (`imagenPublicaDelPortal`); cada paso corta con `null` (la ruta responde un 404 neutro, sin decir por qué: no hay oráculo):
 *  1. La carta se lee con la MISMA puerta que la página (`porCodigo`): código de esa marca, carta en línea, sucursal abierta, empresa que opera, plan que la deja servir y host que corresponde.
 *     Una carta que no se ve no entrega ninguna foto.
 *  2. El segmento resuelve a UN producto por su SUFIJO (nunca por el id interno, C-12; `resolverProductoPorSegmento`), entre los de la carta leída (nunca de lo que pida la ruta). La versión
 *     pedida tiene que ser la guardada, ANTES de ir a ningún lado: un enlace viejo o inventado no cuesta una conexión saliente.
 *  3. La cuenta de la foto tiene que estar entre las que la EMPRESA DE LA CARTA declaró y tiene activas (0102, spec §5.7.2): si no, el mismo 404 y no sale ningún pedido.
 *  4. La memoria decide si hay que salir a pedir; el traedor de la imagen del portal (WebP sin metadatos, hasta 480 px y su peso) es el mismo que usan las fotos de tarjeta del portal.
 */

export type DependenciasDeLaFotoPublica = Readonly<{
  vidriera: Pick<VidrieraPublica, "porCodigo">;
  traedor: Pick<ImagenesExternas, "traerImagenDelPortal">;
  memoria: MemoriaDeLogos;
}>;

/** La dirección de la foto servida (relativa a la carta): la que arma la vista y la que atiende la ruta. */
export const rutaDeLaFotoDelProducto = (
  rutaDeLaCarta: string,
  segmento: string,
  version: string,
): string =>
  `${rutaDeLaCarta}/foto/${encodeURIComponent(segmento)}/${version}${EXTENSION_DE_LOGO_SERVIDO}`;

export async function fotoPublicaDelProducto(
  dependencias: DependenciasDeLaFotoPublica,
  host: AlcanceDelHost,
  codigo: string,
  segmento: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  const version = versionDeLaRuta(tramoDeVersion);
  if (version === null) return null;
  const vidriera = await dependencias.vidriera.porCodigo(host, codigo);
  if (vidriera === null) return null;
  const todos = vidriera.secciones.flatMap((s) => s.productos);
  const resuelto = resolverProductoPorSegmento(
    vidriera.id,
    todos.map((p) => ({ productoId: p.id, nombre: p.nombre })),
    segmento,
  );
  if (!resuelto.ok) return null;
  const producto = todos.find((p) => p.id === resuelto.valor.productoId);
  if (producto === undefined || producto.foto === null) return null;
  const partes = producto.foto.partes;
  if (partes.version !== version) return null;
  const destino = armarDestino(partes, ANCHO_DE_LA_FOTO_DE_TARJETA, vidriera.cuentasDeImagen);
  if (!destino.ok) return null;
  // La carta, el producto y la dirección exacta de la foto: una foto cambiada (otra versión, otra imagen) nunca hereda los bytes ni el fallo de la anterior.
  const clave = `${vidriera.codigo}|foto|${resuelto.valor.productoId}|${direccionCanonica(partes)}`;
  return dependencias.memoria.obtener(clave, async () => {
    const traido = await dependencias.traedor.traerImagenDelPortal(destino.valor);
    if (traido.ok) return ok(traido.valor);
    return err<FalloDeTraida>({ transitorio: traido.error === "OCUPADO" });
  });
}
