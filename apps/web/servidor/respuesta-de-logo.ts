import "server-only";

import type { AlcanceDelHost } from "../../../src/capacidades/experiencia/puerta";
import {
  respuestaDeFalloDelLogo,
  respuestaDelLogo,
} from "../../../src/composicion/respuesta-de-logo";
import {
  fotoDeProductoDeLaVidriera,
  iconoDeLaVidriera,
  logoDeLaVidriera,
  portadaDeLaVidriera,
} from "./vidriera";

/**
 * La ruta del logo de la carta vista desde la aplicación (`app/s/carta/[codigo]/logo/[version]/route.ts`): con la PUERTA ENTERA que resolvió la ruta para el host del pedido (marca y dueño, como
 * las páginas de la carta: H-DOM-1), pide el logo y deja la respuesta a `respuestaDelLogo`. Sin puerta de carta (un host que no es de carta) responde lo mismo que una carta sin logo.
 */
export async function atenderElLogo(
  puerta: AlcanceDelHost | null,
  codigo: string,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    return respuestaDelLogo(
      puerta === null ? null : await logoDeLaVidriera(puerta, codigo, tramoDeVersion),
    );
  } catch {
    // Sin detalle: puede traer datos de conexión. La referencia y el motivo de una caída ya quedan en el registro de la conexión.
    console.error("[carta] no se pudo atender el logo");
    return respuestaDeFalloDelLogo();
  }
}

/** Lo mismo para el ícono cuadrado de la pestaña (`app/s/carta/[codigo]/icono/[version]/route.ts`): misma puerta, misma respuesta única para todo lo que no se sirve. */
export async function atenderElIcono(
  puerta: AlcanceDelHost | null,
  codigo: string,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    return respuestaDelLogo(
      puerta === null ? null : await iconoDeLaVidriera(puerta, codigo, tramoDeVersion),
    );
  } catch {
    console.error("[carta] no se pudo atender el ícono");
    return respuestaDeFalloDelLogo();
  }
}

/** Lo mismo para la imagen de portada de la carta (`app/s/carta/[codigo]/portada/[version]/route.ts`, DEC-CAT-018): misma puerta, misma respuesta única para todo lo que no se sirve. */
export async function atenderLaPortada(
  puerta: AlcanceDelHost | null,
  codigo: string,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    return respuestaDelLogo(
      puerta === null ? null : await portadaDeLaVidriera(puerta, codigo, tramoDeVersion),
    );
  } catch {
    // Sin detalle: puede traer datos de conexión. La referencia y el motivo de una caída ya quedan en el registro de la conexión.
    console.error("[carta] no se pudo atender la portada");
    return respuestaDeFalloDelLogo();
  }
}

/** Lo mismo para la foto de un producto (`app/s/carta/[codigo]/foto/[segmento]/[version]/route.ts`, DEC-CAT-044): misma puerta, misma respuesta única para todo lo que no se sirve. */
export async function atenderLaFotoDeProducto(
  puerta: AlcanceDelHost | null,
  codigo: string,
  segmento: string,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    return respuestaDelLogo(
      puerta === null
        ? null
        : await fotoDeProductoDeLaVidriera(puerta, codigo, segmento, tramoDeVersion),
    );
  } catch {
    // Sin detalle: puede traer datos de conexión. La referencia y el motivo de una caída ya quedan en el registro de la conexión.
    console.error("[carta] no se pudo atender la foto del producto");
    return respuestaDeFalloDelLogo();
  }
}
