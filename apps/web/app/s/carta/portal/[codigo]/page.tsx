import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EstiloDeMarca } from "../../../../../ui/componentes/EstiloDeMarca";
import { PantallaDelPortalPublico } from "../../../../../ui/plantillas/portal-publico/PantallaDelPortalPublico";
import {
  METADATOS_DE_CARTA_NO_DISPONIBLE,
  metadatosDeLaCarta,
} from "../../../../../servidor/metadatos-de-carta";
import { exigirPuerta, nonceDelPedido } from "../../../../../servidor/pedido";
import { portalParaLaPantalla } from "../../../../../servidor/portal-publico";

type Props = Readonly<{ params: Promise<{ codigo: string }> }>;

// El portal de la empresa que ve el comensal al escanear el QR: `/portal/<código>` en el host de carta (la puerta lo reescribe a `/s/carta/portal/<código>`). SUPUESTO (DEC-CAT-011): nunca se indexa (como las
// cartas del host compartido, hasta que el dueño decida otra cosa). El título es el del portal (o el de siempre). Un portal que no se sirve responde la misma página neutra que una carta.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const puerta = await exigirPuerta("CARTA");
  const portal = await portalParaLaPantalla(puerta, (await params).codigo);
  if (portal === null) return METADATOS_DE_CARTA_NO_DISPONIBLE;
  const { codigo } = await params;
  return metadatosDeLaCarta(
    puerta,
    { tipo: "PORTAL", titulo: portal.vista.titulo },
    `/portal/${encodeURIComponent(codigo)}`,
  );
}

export default async function PaginaDelPortal({ params }: Props) {
  const puerta = await exigirPuerta("CARTA");
  const portal = await portalParaLaPantalla(puerta, (await params).codigo);
  if (portal === null) notFound();
  return (
    <>
      <EstiloDeMarca css={portal.vista.css} nonce={await nonceDelPedido()} />
      <PantallaDelPortalPublico vista={portal.vista} />
    </>
  );
}
