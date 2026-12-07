import "server-only";

import type { AlcanceDelHost } from "../../../src/capacidades/experiencia/puerta";
import {
  indiceDeLaRuta,
  type ImagenDelPortalPedida,
} from "../../../src/capacidades/experiencia/portal/imagen-publica-del-portal";
import {
  respuestaDeFalloDelLogo,
  respuestaDelLogo,
} from "../../../src/composicion/respuesta-de-logo";
import { imagenDelPortal } from "./portal-publico";

/**
 * Las rutas de la imagen del portal y de las fotos de sus tarjetas vistas desde la aplicación (`app/s/carta/portal/[codigo]/imagen/...` y `.../foto/...`): con la PUERTA ENTERA que resolvió la ruta
 * para el host del pedido (marca y dueño: H-DOM-1), piden los bytes y dejan la respuesta a la MISMA que arma la del logo de la carta (`respuestaDelLogo`: WebP, `nosniff`, caché por versión; una regla,
 * un lugar). Sin puerta de carta (un host que no es de carta) responde lo mismo que una imagen que no se sirve.
 */
export async function atenderLaImagenDelPortal(
  puerta: AlcanceDelHost | null,
  codigo: string,
  pedida: ImagenDelPortalPedida | null,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    return respuestaDelLogo(
      puerta === null || pedida === null
        ? null
        : await imagenDelPortal(puerta, codigo, pedida, tramoDeVersion),
    );
  } catch {
    // Sin detalle: puede traer datos de conexión. La referencia y el motivo de una caída ya quedan en el registro de la conexión.
    console.error("[portal] no se pudo atender la imagen");
    return respuestaDeFalloDelLogo();
  }
}

/** La foto de una tarjeta: el lugar llega como texto de la dirección; si no es un entero chico sin signo, es la misma respuesta que una foto que no existe. */
export function atenderLaFotoDelPortal(
  puerta: AlcanceDelHost | null,
  codigo: string,
  lugar: string,
  tramoDeVersion: string,
): Promise<Response> {
  const indice = indiceDeLaRuta(lugar);
  return atenderLaImagenDelPortal(
    puerta,
    codigo,
    indice === null ? null : { tipo: "FOTO", indice },
    tramoDeVersion,
  );
}
