import "server-only";

import { resolverProductoPorSegmento } from "../../../src/capacidades/experiencia/vidriera/direccion";
import {
  textosDeVidriera,
  type TextosDeVidriera,
} from "../../../src/capacidades/experiencia/vidriera/textos";
import {
  armarVistaDeVidriera,
  type VistaDeVidriera,
  type VistaDeProducto,
} from "../../../src/capacidades/experiencia/vidriera/vista";
import type { AlcanceDelHost } from "../../../src/capacidades/experiencia/puerta";
import {
  iconoPublicoDeLaCarta,
  logoPublicoDeLaCarta,
} from "../../../src/capacidades/experiencia/vidriera/logo-publico";
import { portadaPublicaDeLaCarta } from "../../../src/capacidades/experiencia/vidriera/portada-publica";
import { fotoPublicaDelProducto } from "../../../src/capacidades/experiencia/vidriera/foto-publica";
import type { CartaDeLaLista, VidrieraPublica } from "../../../src/puertos/vidriera-publica";
import { rutaPublicaDeLaCarta } from "../../../src/capacidades/experiencia/vidriera/ruta-publica";
import { tieneFormaDeNombreDeDireccion } from "../../../src/primitivas/texto/nombre-de-direccion-de-carta";
import { web } from "./composicion";
import { unaVezPorPedido } from "./lectura-por-pedido";

/**
 * Lo que las páginas de la carta piden al servidor (C-2). Es el único lugar que elige la implementación del
 * puerto `VidrieraPublica`: el adaptador real de la composición (la puerta pública de la base, rol `pedernal_publico`, solo lectura; T3 y T5 de la
 * carta real). Se pide en cada uso (el adaptador se arma perezoso y una sola vez). Tampoco hay vocabulario de marca todavía (W4): los textos son
 * los del catálogo.
 */
const vidrieras = (): VidrieraPublica => web.vidrieraPublica();

/** La lectura de una carta por código, UNA vez por pedido: la piden `generateMetadata` y la página (el `Save-Data` solo cambia cómo se arma la vista, no lo que se lee). */
const vidrieraDelPedido = (puerta: AlcanceDelHost, codigo: string) =>
  unaVezPorPedido(puerta, "vidriera.porCodigo", [codigo], () =>
    vidrieras().porCodigo(puerta, codigo),
  );

/** Los textos de la carta cuando no hay una carta a mano (las pantallas de «no está»). */
export function textosPorDefectoDeLaVidriera(): TextosDeVidriera {
  return textosDeVidriera({});
}

export type VidrieraParaLaPantalla = Readonly<{
  vista: VistaDeVidriera;
  textos: TextosDeVidriera;
  /** La dirección pública de la carta (`rutaPublicaDeLaCarta`, DEC-CAT-052): su canónica y a dónde vuelve un plato. */
  rutaPublica: string;
}>;

/**
 * El camino de los RECURSOS de una carta (`/<código>`): la base de la que cuelgan su logo, su portada, sus fotos y la página de cada plato, que solo se piden por código. La dirección pública de
 * la carta en sí (canónica, sitemap, enlaces) es otra cosa: `rutaPublicaDeLaCarta` (DEC-CAT-052).
 */
function rutaDeRecursosDe(codigo: string): string {
  return `/${encodeURIComponent(codigo)}`;
}

/**
 * El código de la carta que nombra el primer tramo de la dirección (DEC-CAT-017): si el tramo tiene la forma de un NOMBRE de dirección (3 a 21 caracteres: nunca un código, que tiene 22 o más) se resuelve
 * por nombre dentro del alcance del host; si no, es el código y se devuelve tal cual (`porCodigo` lo valida). `null` = no hay tal carta (la misma respuesta para todo). `puerta` es la resuelta para el
 * host del pedido, nunca un dato del cliente. De acá en adelante la página sigue por código: el logo, los productos y la portada se sirven desde `/<código>/…`.
 */
export async function codigoDeLaCartaDeLaRuta(
  puerta: AlcanceDelHost,
  tramo: string,
): Promise<string | null> {
  return tieneFormaDeNombreDeDireccion(tramo)
    ? unaVezPorPedido(puerta, "vidriera.codigoDeLaDireccion", [tramo], () =>
        vidrieras().codigoDeLaDireccion(puerta, tramo),
      )
    : tramo;
}

/**
 * La carta lista para pintar, o `null` si no existe en ESA marca (misma respuesta para cualquier código malo).
 * `puerta` es la resuelta para el host del pedido (`exigirPuerta("CARTA")`), nunca un dato del cliente (S2): lleva la marca y el dueño del host, y un host dedicado
 * a una empresa solo sirve la de ella (H-DOM-1). Se pasa ENTERA: no hay forma de pedir una carta sin el dueño.
 */
export async function vidrieraParaLaPantalla(
  puerta: AlcanceDelHost,
  codigo: string,
  /** El pedido trae `Save-Data: on` (`ahorroDeDatosDelPedido`): el modelo efectivo es Lista. */
  ahorroDeDatos = false,
): Promise<VidrieraParaLaPantalla | null> {
  const vidriera = await vidrieraDelPedido(puerta, codigo);
  if (vidriera === null) return null;
  const textos = textosDeVidriera({});
  return {
    vista: armarVistaDeVidriera(
      vidriera,
      rutaDeRecursosDe(codigo),
      ahorroDeDatos,
      textos.conAEleccion,
    ),
    textos,
    rutaPublica: rutaPublicaDeLaCarta(vidriera),
  };
}

/**
 * Las cartas de la raíz del host (`/` en un host de carta): solo las de la empresa dueña de un host DEDICADO; en el host compartido, siempre vacío (el puerto lo garantiza).
 * `puerta` es la resuelta para el host del pedido (S2), nunca un dato del cliente.
 */
export function cartasDeLaRaiz(puerta: AlcanceDelHost): Promise<readonly CartaDeLaLista[]> {
  return vidrieras().listarDelHost(puerta);
}

/** Un producto de la carta por el último tramo de su dirección (`<slug>-<h8>`), o `null` si ya no está. */
export async function productoParaLaPantalla(
  puerta: AlcanceDelHost,
  codigo: string,
  segmento: string,
): Promise<(VidrieraParaLaPantalla & Readonly<{ producto: VistaDeProducto }>) | null> {
  const vidriera = await vidrieraDelPedido(puerta, codigo);
  if (vidriera === null) return null;
  const textos = textosDeVidriera({});
  const vista = armarVistaDeVidriera(
    vidriera,
    rutaDeRecursosDe(codigo),
    false,
    textos.conAEleccion,
  );
  const resuelto = resolverProductoPorSegmento(
    vidriera.id,
    vidriera.secciones
      .flatMap((s) => s.productos)
      .map((p) => ({ productoId: p.id, nombre: p.nombre })),
    segmento,
  );
  if (!resuelto.ok) return null;
  const producto = vista.secciones
    .flatMap((s) => s.productos)
    .find((p) => p.segmento === resuelto.valor.direccion.segmento);
  return producto === undefined
    ? null
    : { vista, textos, producto, rutaPublica: rutaPublicaDeLaCarta(vidriera) };
}

/**
 * Los bytes del logo de la carta, o `null` (la ruta responde un 404 neutro). La carta se mira con la misma puerta que la página; el resto es `logoPublicoDeLaCarta`.
 * `puerta` es la resuelta para el host del pedido (S2), nunca un dato del cliente.
 */
export async function logoDeLaVidriera(
  puerta: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  return logoPublicoDeLaCarta(
    {
      vidriera: vidrieras(),
      traedor: web.imagenesExternas(),
      memoria: web.memoriaDeLogos(),
    },
    puerta,
    codigo,
    tramoDeVersion,
  );
}

/** Los bytes del ÍCONO cuadrado de la pestaña de la carta, o `null` (404 neutro): la misma puerta que el logo y el resto es `iconoPublicoDeLaCarta`. */
export async function iconoDeLaVidriera(
  puerta: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  return iconoPublicoDeLaCarta(
    {
      vidriera: vidrieras(),
      traedor: web.imagenesExternas(),
      memoria: web.memoriaDeLogos(),
    },
    puerta,
    codigo,
    tramoDeVersion,
  );
}

/**
 * Los bytes de la imagen de portada de la carta (DEC-CAT-018), o `null` (la ruta responde un 404 neutro): la misma puerta que la página y el resto es `portadaPublicaDeLaCarta`.
 * `puerta` es la resuelta para el host del pedido (S2), nunca un dato del cliente.
 */
export async function portadaDeLaVidriera(
  puerta: AlcanceDelHost,
  codigo: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  return portadaPublicaDeLaCarta(
    {
      vidriera: vidrieras(),
      traedor: web.imagenesExternas(),
      memoria: web.memoriaDeLogos(),
    },
    puerta,
    codigo,
    tramoDeVersion,
  );
}

/**
 * Los bytes de la foto de un producto (DEC-CAT-044), o `null` (la ruta responde un 404 neutro): la misma puerta que la página y el resto es `fotoPublicaDelProducto`.
 * `puerta` es la resuelta para el host del pedido (S2), nunca un dato del cliente.
 */
export async function fotoDeProductoDeLaVidriera(
  puerta: AlcanceDelHost,
  codigo: string,
  segmento: string,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  return fotoPublicaDelProducto(
    {
      vidriera: vidrieras(),
      traedor: web.imagenesExternas(),
      memoria: web.memoriaDeLogos(),
    },
    puerta,
    codigo,
    segmento,
    tramoDeVersion,
  );
}
