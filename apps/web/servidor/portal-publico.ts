import "server-only";

import {
  esHostDedicado,
  type AlcanceDelHost,
  type PuertaResuelta,
} from "../../../src/capacidades/experiencia/puerta";
import {
  armarVistaDelPortal,
  tarjetasEnOrden,
  type RutasDeImagenDelPortal,
  type VistaDelPortal,
} from "../../../src/capacidades/experiencia/portal/vista-del-portal";
import {
  imagenPublicaDelPortal,
  rutaDeLaFotoDelPortal,
  rutaDeLaImagenDelPortal,
  rutaDelLogoDelPortal,
  type ImagenDelPortalPedida,
} from "../../../src/capacidades/experiencia/portal/imagen-publica-del-portal";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import type { PortalPublicado } from "../../../src/puertos/portal-publico";
import { web } from "./composicion";
import { unaVezPorPedido } from "./lectura-por-pedido";
import { metadatosDeLaCarta } from "./metadatos-de-carta";
import type { Metadata } from "next";

/**
 * Lo que la página pública del portal pide al servidor (la que ve el comensal al escanear el QR de la empresa). Es el único lugar que elige la implementación del puerto `PortalPublico`: el
 * adaptador real de la composición (la puerta pública, rol `pedernal_publico`, solo lectura). `puerta` es la resuelta para el host del pedido (`exigirPuerta("CARTA")`), nunca un dato del cliente:
 * lleva la marca y el dueño del host, y un host dedicado a una empresa solo sirve el portal de ella. Sin vocabulario de marca todavía: los textos son los del catálogo.
 */

/** `tituloDePagina`: el de `<title>` y de compartir («Cartas de {sitio}», DEC-CAT-055); el que se ve en la página es `vista.titulo`, que no cambia. */
export type PortalParaElComensal = Readonly<{ vista: VistaDelPortal; tituloDePagina: string }>;

/**
 * Las direcciones de las imágenes que el portal sirve desde la suya: solo las de una cuenta que la empresa tiene declarada y activa (la ruta lo vuelve a exigir), así la página no enlaza una imagen que
 * no se va a servir. La imagen es de la variante B; la foto, de la tarjeta que ocupa ese lugar del listado.
 */
function rutasDeImagenDe(portal: PortalPublicado): RutasDeImagenDelPortal {
  const declarada = (cuenta: string): boolean => portal.cuentasDeImagen.includes(cuenta);
  const tarjetas = tarjetasEnOrden(portal);
  return {
    logo:
      portal.logo !== null && declarada(portal.logo.cuenta)
        ? rutaDelLogoDelPortal(portal.codigo, portal.logo.version)
        : null,
    imagen:
      portal.variante === "B" && portal.imagen !== null && declarada(portal.imagen.cuenta)
        ? rutaDeLaImagenDelPortal(portal.codigo, portal.imagen.version)
        : null,
    foto: (indice) => {
      const foto = tarjetas[indice]?.foto ?? null;
      return foto !== null && declarada(foto.cuenta)
        ? rutaDeLaFotoDelPortal(portal.codigo, indice, foto.version)
        : null;
    },
  };
}

/** El portal listo para pintar, o `null` si no se sirve (código inexistente, de otra marca o de otra empresa en un host dedicado, plan que no lo deja, empresa que no opera: la misma respuesta para todo). */
export async function portalParaLaPantalla(
  puerta: PuertaResuelta,
  codigo: string,
): Promise<PortalParaElComensal | null> {
  // La lectura se hace una vez por pedido (la piden `generateMetadata` y la página); el armado de la vista sigue siendo de cada llamada.
  const portal = await unaVezPorPedido(puerta, "portal.porCodigo", [codigo], () =>
    web.portalPublico().porCodigo(puerta, codigo),
  );
  if (portal === null) return null;
  return {
    vista: armarVistaDelPortal(
      portal,
      {
        verLaCarta: texto({}, "portal.ver_la_carta"),
        volverAlPortal: texto({}, "portal.volver"),
        lineaPorDefecto: texto({}, "portal.linea_por_defecto"),
        tituloPorDefecto: texto({}, "portal.titulo_por_defecto"),
      },
      rutasDeImagenDe(portal),
    ),
    // El sitio es el mismo nombre de marca que `metadatosDeLaCarta` pone como nombre del sitio: una sola fuente, la puerta del host.
    tituloDePagina: texto({}, "portal.titulo_de_pagina", { sitio: puerta.marca.nombre }),
  };
}

/**
 * El camino público de un portal en el host de carta: UN solo lugar, lo usan el enlace «← PORTAL», la canónica, el mapa del sitio y la raíz del host compartido. En un host DEDICADO a una empresa
 * (su instalación, DEC-CAT-069) el portal vive en la raíz y su código no se muestra nunca: `/`. En un host compartido, `/portal/<código>` (el código es necesario). `host` es el de la puerta resuelta, nunca un dato del cliente.
 */
export const rutaPublicaDelPortal = (host: AlcanceDelHost, codigo: string): string =>
  esHostDedicado(host.duenio) ? "/" : `/portal/${encodeURIComponent(codigo)}`;

/** Los metadatos del portal servido en `ruta` (la que devuelve `rutaPublicaDelPortal`): UN solo lugar para la raíz del host dedicado y para `/portal/<código>`. */
export function metadatosDelPortal(
  puerta: PuertaResuelta,
  portal: PortalParaElComensal,
  ruta: string,
): Metadata {
  return metadatosDeLaCarta(
    puerta,
    {
      tipo: "PORTAL",
      tituloDePagina: portal.tituloDePagina,
      linea: portal.vista.lineaSuperior,
      lugares: (portal.vista.tarjetas.length > 0 ? portal.vista.tarjetas : portal.vista.zonas).map(
        (l) => l.nombre,
      ),
    },
    ruta,
    portal.vista.logo,
  );
}

/**
 * El código del portal que muestra la RAÍZ del host, o `null` si no hay ninguno que se sirva o hay más de uno (la raíz queda como siempre). `puerta` es la resuelta para el host del pedido
 * (`exigirPuerta("CARTA")`), nunca un dato del cliente.
 */
export function codigoDelPortalDeLaRaiz(puerta: AlcanceDelHost): Promise<string | null> {
  return unaVezPorPedido(puerta, "portal.codigoDeLaRaiz", [], () =>
    web.portalPublico().codigoDeLaRaiz(puerta),
  );
}

export type EnlaceAlPortal = Readonly<{ href: string; texto: string }>;

/**
 * El enlace «← PORTAL» de UNA carta, o `null` si la carta no tiene portal que se sirva (sin portal servible no hay flecha). El camino del portal sale de `rutaPublicaDelPortal` (`/` en un host dedicado; `/portal/<código>` en uno compartido, que la
 * puerta reescribe dentro de la carta). `puerta` es la resuelta para el host del pedido, nunca un dato del cliente.
 */
export async function enlaceAlPortalDeLaCarta(
  puerta: AlcanceDelHost,
  codigoDeCarta: string,
): Promise<EnlaceAlPortal | null> {
  const codigo = await unaVezPorPedido(
    puerta,
    "portal.codigoDelPortalDeLaCarta",
    [codigoDeCarta],
    () => web.portalPublico().codigoDelPortalDeLaCarta(puerta, codigoDeCarta),
  );
  if (codigo === null) return null;
  return { href: rutaPublicaDelPortal(puerta, codigo), texto: texto({}, "portal.volver") };
}

/**
 * Los bytes de la imagen del portal o de la foto de una tarjeta, o `null` (la ruta responde un 404 neutro). El portal se lee con la misma puerta que la página; el resto es `imagenPublicaDelPortal`.
 * `puerta` es la resuelta para el host del pedido (S2), nunca un dato del cliente.
 */
export function imagenDelPortal(
  puerta: AlcanceDelHost,
  codigo: string,
  pedida: ImagenDelPortalPedida,
  tramoDeVersion: string,
): Promise<Uint8Array | null> {
  return imagenPublicaDelPortal(
    {
      portal: web.portalPublico(),
      traedor: web.imagenesExternas(),
      memoria: web.memoriaDeImagenesDelPortal(),
    },
    puerta,
    codigo,
    pedida,
    tramoDeVersion,
  );
}
