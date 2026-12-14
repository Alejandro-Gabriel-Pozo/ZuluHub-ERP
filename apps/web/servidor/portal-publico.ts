import "server-only";

import type { Metadata } from "next";
import { cache } from "react";
import type { AlcanceDelHost, PuertaResuelta } from "../../../src/capacidades/experiencia/puerta";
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
import { metadatosDeLaCarta } from "./metadatos-de-carta";

/**
 * Lo que la página pública del portal pide al servidor (la que ve el comensal al escanear el QR de la empresa). Es el único lugar que elige la implementación del puerto `PortalPublico`: el
 * adaptador real de la composición (la puerta pública, rol `pedernal_publico`, solo lectura). `puerta` es la resuelta para el host del pedido (`exigirPuerta("CARTA")`), nunca un dato del cliente:
 * lleva la marca y el dueño del host, y un host dedicado a una empresa solo sirve el portal de ella. Sin vocabulario de marca todavía: los textos son los del catálogo.
 */

/** `tituloDePagina`: el de `<title>` y de compartir («Cartas de {sitio}», DEC-CAT-055); el que se ve en la página es `vista.titulo`, que no cambia. */
export type PortalParaElComensal = Readonly<{ vista: VistaDelPortal; tituloDePagina: string }>;

/**
 * La lectura del portal, una vez por pedido: la página y su `generateMetadata` (y la raíz del host, que muestra el portal en `/`) piden lo mismo. `cache` de React no cruza pedidos; la clave es la
 * puerta del pedido (el mismo objeto: `puertaOpcional` es por pedido) y el código. Previene: la misma consulta dos veces por visita (medido el 14/12/2026 en el portal de HDN).
 */
const portalDelPedido = cache((puerta: AlcanceDelHost, codigo: string) =>
  web.portalPublico().porCodigo(puerta, codigo),
);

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
  const portal = await portalDelPedido(puerta, codigo);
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

/** El camino público de un portal en el host de carta (`/portal/<código>`): UN solo lugar, lo usan el enlace «← PORTAL» y la raíz del host. */
export const rutaPublicaDelPortal = (codigo: string): string =>
  `/portal/${encodeURIComponent(codigo)}`;

/**
 * El código del portal que muestra la RAÍZ del host, o `null` si no hay ninguno que se sirva o hay más de uno (la raíz queda como siempre). `puerta` es la resuelta para el host del pedido
 * (`exigirPuerta("CARTA")`), nunca un dato del cliente.
 */
export const codigoDelPortalDeLaRaiz = cache((puerta: AlcanceDelHost): Promise<string | null> =>
  web.portalPublico().codigoDeLaRaiz(puerta),
);

/**
 * Los metadatos del portal (título, descripción, canónica `/portal/<código>`, Open Graph y `robots`): los arma `metadatosDeLaCarta`, como los de la carta. Un solo lugar para la página del portal y
 * para la raíz del host, que muestra el mismo portal (la raíz cambia solo `robots`: no se indexa, y su canónica es la del portal).
 */
export function metadatosDelPortal(
  puerta: PuertaResuelta,
  portal: PortalParaElComensal,
  codigo: string,
): Metadata {
  const { vista } = portal;
  return metadatosDeLaCarta(
    puerta,
    {
      tipo: "PORTAL",
      tituloDePagina: portal.tituloDePagina,
      linea: vista.lineaSuperior,
      lugares: (vista.tarjetas.length > 0 ? vista.tarjetas : vista.zonas).map((l) => l.nombre),
    },
    rutaPublicaDelPortal(codigo),
  );
}

export type EnlaceAlPortal = Readonly<{ href: string; texto: string }>;

/**
 * El enlace «← PORTAL» de UNA carta, o `null` si la carta no tiene portal que se sirva (sin portal servible no hay flecha). El camino del portal en la dirección pública es `/portal/<código>` (la
 * puerta lo reescribe dentro de la carta). `puerta` es la resuelta para el host del pedido, nunca un dato del cliente.
 */
export async function enlaceAlPortalDeLaCarta(
  puerta: AlcanceDelHost,
  codigoDeCarta: string,
): Promise<EnlaceAlPortal | null> {
  const codigo = await web.portalPublico().codigoDelPortalDeLaCarta(puerta, codigoDeCarta);
  if (codigo === null) return null;
  return { href: rutaPublicaDelPortal(codigo), texto: texto({}, "portal.volver") };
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
