import "server-only";

import {
  RUTA_DEL_MAPA_DEL_SITIO,
  ROBOTS_CERRADO,
  textoDeRobots,
  xmlDelMapa,
} from "../../../src/capacidades/experiencia/buscadores";
import { direccionCanonica } from "../../../src/capacidades/experiencia/metadatos";
import type {
  AlcanceDelHost,
  SuperficieServible,
} from "../../../src/capacidades/experiencia/puerta";
import { puertaEsIndexable, puertaOpcional } from "./pedido";
import { codigoDelPortalDeLaRaiz, rutaPublicaDelPortal } from "./portal-publico";
import { rutaPublicaDeLaCarta } from "../../../src/capacidades/experiencia/vidriera/ruta-publica";
import { cartasDeLaRaiz } from "./vidriera";
import { sitioDeLaPuerta } from "./sitio-publico";

/**
 * `robots.txt` y `sitemap.xml` de cada host (DEC-CAT-050). El host se resuelve OTRA VEZ acá (S2: nunca un dato del cliente) y la decisión es la única regla (`puertaEsIndexable`, la misma de
 * `X-Robots-Tag` y `<meta robots>`). Lo que no se resuelve o no se indexa queda cerrado: `Disallow: /` y el mapa no existe (404 neutro).
 */

const SIN_CACHE = { "Cache-Control": "private, no-store" } as const;

/** El `robots.txt` del host del pedido para esa superficie. Solo el host de carta publica mapa. */
export async function respuestaDeRobots(superficie: SuperficieServible): Promise<Response> {
  const puerta = await puertaOpcional(superficie);
  // El sitio apagado (o que no se sirve) queda cerrado aunque el host esté activo.
  const cerrado =
    puerta === null || (superficie === "SITIO" && (await sitioDeLaPuerta(puerta)) === null);
  const texto =
    puerta === null || cerrado
      ? ROBOTS_CERRADO
      : textoDeRobots(
          puertaEsIndexable(puerta),
          superficie === "CARTA" || superficie === "SITIO"
            ? direccionCanonica(puerta.host, RUTA_DEL_MAPA_DEL_SITIO)
            : null,
        );
  return new Response(texto, {
    status: 200,
    headers: { ...SIN_CACHE, "Content-Type": "text/plain; charset=utf-8" },
  });
}

/**
 * El alcance con el que el mapa lista las cartas: el de la puerta, salvo en el dominio de una marca de cliente con UNA sola empresa (DEC-CAT-051), donde se acota a ESA empresa dentro de la MISMA marca.
 * Nunca es más ancho que la puerta: la marca sigue siendo la del host y cada carta se confirma con `porCodigo` (que exige marca y empresa). El host compartido de una marca no lista nada (como siempre).
 */
export function alcanceDeLasCartasDelMapa(puerta: AlcanceDelHost): AlcanceDelHost {
  const { duenio } = puerta;
  return duenio.tipo === "MARCA" && duenio.empresaUnica !== undefined
    ? { marcaId: puerta.marcaId, duenio: { tipo: "EMPRESA", empresaId: duenio.empresaUnica } }
    : puerta;
}

/**
 * El `sitemap.xml` de un host de carta que se indexa: el portal que muestra su raíz y las cartas en línea de la empresa DUEÑA de ese host, cada una con su dirección canónica (`/` en un host dedicado, `/portal/<código>` en uno compartido, y
 * `/<código>`), sin productos. Las dos lecturas son las de la raíz del host, acotadas por la puerta entera (marca y dueño, H-DOM-1): el host compartido no lista cartas y un host dedicado solo las de
 * su empresa. Un host que no se indexa no tiene mapa: el mismo 404 neutro que cualquier ruta que no existe.
 */
export async function respuestaDelMapa(): Promise<Response> {
  const puerta = await puertaOpcional("CARTA");
  if (puerta === null || !puertaEsIndexable(puerta)) {
    return new Response(null, { status: 404, headers: SIN_CACHE });
  }
  const [portal, cartas] = await Promise.all([
    codigoDelPortalDeLaRaiz(puerta),
    cartasDeLaRaiz(alcanceDeLasCartasDelMapa(puerta)),
  ]);
  const direcciones = [
    ...(portal === null
      ? []
      : [direccionCanonica(puerta.host, rutaPublicaDelPortal(puerta, portal))]),
    ...cartas.map((c) => direccionCanonica(puerta.host, rutaPublicaDeLaCarta(c))),
  ];
  return new Response(xmlDelMapa(direcciones), {
    status: 200,
    headers: { ...SIN_CACHE, "Content-Type": "application/xml; charset=utf-8" },
  });
}

/** El `sitemap.xml` de un host de sitio: su inicio y el alojamiento si hay, y solo si el sitio se sirve y el host se indexa. */
export async function respuestaDelMapaDelSitio(): Promise<Response> {
  const puerta = await puertaOpcional("SITIO");
  const sitio = puerta === null ? null : await sitioDeLaPuerta(puerta);
  if (puerta === null || !puertaEsIndexable(puerta) || sitio === null) {
    return new Response(null, { status: 404, headers: SIN_CACHE });
  }
  const rutas = sitio.alojamiento.length === 0 ? ["/"] : ["/", "/alojamiento"];
  return new Response(xmlDelMapa(rutas.map((r) => direccionCanonica(puerta.host, r))), {
    status: 200,
    headers: { ...SIN_CACHE, "Content-Type": "application/xml; charset=utf-8" },
  });
}
