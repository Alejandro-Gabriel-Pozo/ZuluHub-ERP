import "server-only";

import type { Metadata } from "next";
import type { PuertaResuelta } from "../../../src/capacidades/experiencia/puerta";
import {
  acortar,
  direccionCanonica,
  LARGO_DE_LA_DESCRIPCION_DE_PAGINA,
} from "../../../src/capacidades/experiencia/metadatos";
import { fotoPublicaDelSitio } from "../../../src/capacidades/experiencia/sitio/foto-publica-del-sitio";
import {
  armarVistaDelSitio,
  type VistaDelSitio,
} from "../../../src/capacidades/experiencia/sitio/vista-del-sitio";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import {
  respuestaDeFalloDelLogo,
  respuestaDelLogo,
} from "../../../src/composicion/respuesta-de-logo";
import type { SitioPublicado } from "../../../src/puertos/sitio-publico";
import { web } from "./composicion";
import { unaVezPorPedido } from "./lectura-por-pedido";
import { puertaEsIndexable } from "./pedido";

/** Lo que la página del sitio pide al servidor. `puerta` es la resuelta para el host del pedido (`exigirPuerta("SITIO")`), nunca un dato del cliente. */
export function sitioDeLaPuerta(puerta: PuertaResuelta): Promise<SitioPublicado | null> {
  return unaVezPorPedido(puerta, "sitio.delHost", [], () => web.sitioPublico().delHost(puerta));
}

export async function sitioParaLaPantalla(puerta: PuertaResuelta): Promise<VistaDelSitio | null> {
  const sitio = await sitioDeLaPuerta(puerta);
  return sitio === null
    ? null
    : armarVistaDelSitio(sitio, {
        verLaCarta: texto({}, "portal.ver_la_carta"),
        hastaUnaPersona: texto({}, "sitio.hasta_una"),
        hastaVarias: texto({}, "sitio.hasta_varias", { n: "{n}" }),
      });
}

/** Título y descripción salen de lo que escribió el negocio; solo se indexa lo que se sirve en un host indexable. */
export async function metadatosDelSitio(puerta: PuertaResuelta, ruta = "/"): Promise<Metadata> {
  const sitio = await sitioDeLaPuerta(puerta);
  if (sitio === null) return { robots: { index: false, follow: false } };
  const indexa = puertaEsIndexable(puerta);
  return {
    title: sitio.encabezado,
    ...(sitio.texto === null
      ? {}
      : {
          description: acortar(sitio.texto.replace(/\s+/g, " "), LARGO_DE_LA_DESCRIPCION_DE_PAGINA),
        }),
    alternates: { canonical: direccionCanonica(puerta.host, ruta) },
    robots: { index: indexa, follow: indexa },
  };
}

/** Los textos propios de las dos páginas del sitio. */
export const textosDeLasPaginasDelSitio = () => ({
  verAlojamiento: texto({}, "sitio.ver_alojamiento"),
  alojamiento: texto({}, "sitio.alojamiento"),
});

export async function atenderLaFotoDelSitio(
  puerta: PuertaResuelta | null,
  lugar: string,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    return respuestaDelLogo(
      puerta === null
        ? null
        : await fotoPublicaDelSitio(
            {
              sitio: web.sitioPublico(),
              traedor: web.imagenesExternas(),
              memoria: web.memoriaDeImagenesDelPortal(),
            },
            puerta,
            lugar,
            tramoDeVersion,
          ),
    );
  } catch {
    // Sin detalle: puede traer datos de conexión. El motivo de una caída ya queda en el registro de la conexión.
    console.error("[sitio] no se pudo atender la imagen");
    return respuestaDeFalloDelLogo();
  }
}
