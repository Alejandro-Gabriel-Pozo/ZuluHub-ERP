import "server-only";

import type { AlcanceDelHost } from "../../../src/capacidades/experiencia/puerta";
import {
  armarVistaDelPortal,
  type RutasDeImagenDelPortal,
  type VistaDelPortal,
} from "../../../src/capacidades/experiencia/portal/vista-del-portal";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import { web } from "./composicion";

/**
 * Lo que la página pública del portal pide al servidor (la que ve el comensal al escanear el QR de la empresa). Es el único lugar que elige la implementación del puerto `PortalPublico`: el
 * adaptador real de la composición (la puerta pública, rol `pedernal_publico`, solo lectura). `puerta` es la resuelta para el host del pedido (`exigirPuerta("CARTA")`), nunca un dato del cliente:
 * lleva la marca y el dueño del host, y un host dedicado a una empresa solo sirve el portal de ella. Sin vocabulario de marca todavía: los textos son los del catálogo.
 */

/** Hasta que las imágenes se sirvan desde nuestra dirección (la CSP no deja las de otro sitio), el portal sale sin imagen ni fotos: queda el listado. */
const SIN_IMAGENES: RutasDeImagenDelPortal = { imagen: null, foto: () => null };

export type PortalParaElComensal = Readonly<{ vista: VistaDelPortal }>;

/** El portal listo para pintar, o `null` si no se sirve (código inexistente, de otra marca o de otra empresa en un host dedicado, plan que no lo deja, empresa que no opera: la misma respuesta para todo). */
export async function portalParaLaPantalla(
  puerta: AlcanceDelHost,
  codigo: string,
): Promise<PortalParaElComensal | null> {
  const portal = await web.portalPublico().porCodigo(puerta, codigo);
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
      SIN_IMAGENES,
    ),
  };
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
  return { href: `/portal/${encodeURIComponent(codigo)}`, texto: texto({}, "portal.volver") };
}
