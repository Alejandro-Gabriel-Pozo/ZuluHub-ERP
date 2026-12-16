import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { EstiloDeMarca } from "../../../../../ui/componentes/EstiloDeMarca";
import { PantallaDelPortalPublico } from "../../../../../ui/plantillas/portal-publico/PantallaDelPortalPublico";
import { METADATOS_DE_CARTA_NO_DISPONIBLE } from "../../../../../servidor/metadatos-de-carta";
import { exigirPuerta, nonceDelPedido } from "../../../../../servidor/pedido";
import {
  metadatosDelPortal,
  portalParaLaPantalla,
  rutaPublicaDelPortal,
} from "../../../../../servidor/portal-publico";
import { esHostDedicado } from "../../../../../../../src/capacidades/experiencia/puerta";

type Props = Readonly<{ params: Promise<{ codigo: string }> }>;

// El portal de la empresa que ve el comensal al escanear el QR: `/portal/<código>` en el host de carta COMPARTIDO (en uno dedicado vive en `/`, DEC-CAT-069) (la puerta lo reescribe a `/s/carta/portal/<código>`). Se indexa con la misma regla que la carta
// (DEC-CAT-050: solo en el dominio propio de una empresa). El título de la página es «Cartas de {sitio}» (DEC-CAT-055; el h1 sigue siendo el del portal); la descripción, su línea y sus lugares. Un portal que no se sirve responde la misma página neutra que una carta.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const puerta = await exigirPuerta("CARTA");
  const { codigo } = await params;
  const portal = await portalParaLaPantalla(puerta, codigo);
  if (portal === null) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  return metadatosDelPortal(puerta, portal, rutaPublicaDelPortal(puerta, codigo));
}

export default async function PaginaDelPortal({ params }: Props) {
  const puerta = await exigirPuerta("CARTA");
  const { codigo } = await params;
  const portal = await portalParaLaPantalla(puerta, codigo);
  if (portal === null) notFound();
  // En un host dedicado a una empresa el portal vive en la raíz y su código no se muestra (DEC-CAT-069): la dirección vieja pasa a `/` (308; la puerta no deja cachear la respuesta, así que si el host deja de
  // ser dedicado, esta dirección vuelve a servirse). Solo si el portal se sirve: un código que no se sirve sigue siendo la misma 404 neutra, sin oráculo.
  if (esHostDedicado(puerta.duenio)) permanentRedirect(rutaPublicaDelPortal(puerta, codigo));
  return (
    <>
      <EstiloDeMarca css={portal.vista.css} nonce={await nonceDelPedido()} />
      <PantallaDelPortalPublico vista={portal.vista} />
    </>
  );
}
